// A read DXF + the user's choice of layers and units -> a home-v1 document.
//
//   1. Wall lines from the wall layers, to metres, y flipped (CAD's y points
//      up, the plan's down), moved so the plan starts MARGIN_M from the corner.
//   2. Face pairs: CAD draws a wall as its two faces. Parallel lines between
//      MIN_THICKNESS_M and MAX_THICKNESS_M apart become one centre line where
//      they overlap, as thick as the gap (exact, no guessing). Nearest pairs
//      first; each stretch of a line pairs once.
//   3. Lines left unpaired: short ones are end caps of drawn walls (dropped);
//      the rest are single-line walls, 0.25 m when on the plan's outer edge,
//      else 0.12 m (decision 3), decided once rooms exist.
//   4. Gaps: drawings break the wall at a door or window. Two pieces of one
//      wall line with an opening in the gap between them get a piece across it.
//   5. Then the same bridge as an image import (detectionToCanvas at
//      DXF_PIXELS_PER_METRE: weld corners, split at junctions, attach and fit
//      openings) and legacyToHome. Texts on label layers become labels.
// Pure and deterministic.
import {
  levelRooms,
  legacyToHome,
  pointInPolygon,
  withDefaultStyle,
  type HomeV1,
} from '@xplor/home'
import { UnprocessableError } from '../../errors'
import { detectionToCanvas, validateCanvasV2 } from '../converter'
import type { DetectionV1 } from '../converter/types'
import type { DxfDrawing, Pt } from './read'
import { boundsOf, METRES_PER, type DxfUnit } from './summary'

export interface DxfMapping {
  walls: string[]
  doors: string[]
  windows: string[]
  labels: string[]
  units: DxfUnit
}

export interface DxfImport {
  home: HomeV1
  // The 2D board (board px at DXF_PIXELS_PER_METRE) that holds the plan.
  board: { width: number; height: number }
  notes: string[]
}

export const DXF_PIXELS_PER_METRE = 100
const MARGIN_M = 1
export const MIN_THICKNESS_M = 0.05
export const MAX_THICKNESS_M = 0.6
const PARALLEL_SIN = Math.sin((2 * Math.PI) / 180)
const MIN_OVERLAP_M = 0.1
const MIN_LINE_M = 0.02
export const EXTERIOR_THICKNESS_M = 0.25
export const INTERIOR_THICKNESS_M = 0.12
// A gap may be this much wider than the opening that sits in it.
const GAP_SLACK_M = 0.3
// Lines this close (m) to one another's line count as one wall line.
const SAME_LINE_M = 0.05
// Probe distance (m) either side of a single-line wall to find the outside.
const SIDE_PROBE_M = 0.1
const SINGLE = 'line_'
// Face pairing compares every two lines: past this many wall lines it would hold
// the server for seconds (6,000 lines take ~0.4 s). A home's wall layers hold
// far fewer; more means furniture or detail layers were chosen as walls.
export const MAX_WALL_LINES = 10_000

interface Line {
  a: Pt
  b: Pt
}
interface PlanWall extends Line {
  id: string
  thickness: number // metres; 0 = single line, decided later
}

export function buildHome(drawing: DxfDrawing, mapping: DxfMapping, wallHeight: number): DxfImport {
  const notes: string[] = []
  const k = METRES_PER[mapping.units]
  const wallLayers = new Set(mapping.walls)
  const raw = drawing.segments.filter((s) => wallLayers.has(s.layer))
  if (raw.length > MAX_WALL_LINES) {
    throw new UnprocessableError(
      `The chosen wall layers hold ${raw.length} lines, more than a home's walls ` +
        `(at most ${MAX_WALL_LINES}). Choose only the layers the walls are drawn on.`,
      'DXF_TOO_MANY_LINES',
    )
  }
  const box = boundsOf(raw.flatMap((s) => [s.a, s.b]))
  if (!box) {
    throw new UnprocessableError(
      'The chosen wall layers hold no lines. Pick the layers the walls are drawn on.',
      'DXF_NO_WALLS',
    )
  }
  const toPlan = (p: Pt): Pt => ({
    x: (p.x - box.minX) * k + MARGIN_M,
    y: (box.maxY - p.y) * k + MARGIN_M,
  })

  const lines = dedupe(
    raw.map((s) => ({ a: toPlan(s.a), b: toPlan(s.b) })).filter((l) => len(l) >= MIN_LINE_M),
  )
  const { walls, singles } = pairFaces(lines)
  const kept = singles.filter((l) => len(l) > MAX_THICKNESS_M)
  if (singles.length > kept.length) {
    notes.push(`${singles.length - kept.length} short unpaired lines (wall ends) were left out.`)
  }
  const planWalls: PlanWall[] = [
    ...walls.map((w, i) => ({ ...w, id: `wall_${i + 1}` })),
    ...kept.map((l, i) => ({ ...l, id: `${SINGLE}${i + 1}`, thickness: 0 })),
  ]

  const openingLayers = new Map<string, 'door' | 'window'>([
    ...mapping.windows.map((l) => [l, 'window'] as const),
    ...mapping.doors.map((l) => [l, 'door'] as const),
  ])
  const openings = drawing.inserts.flatMap((ins) => {
    const type = openingLayers.get(ins.layer)
    return type ? [{ type, at: toPlan(ins.centre), width: ins.width * k }] : []
  })
  planWalls.push(...fillGaps(planWalls, openings))

  const px = (m: number) => m * DXF_PIXELS_PER_METRE
  const placeholder = INTERIOR_THICKNESS_M
  const detection: DetectionV1 = {
    walls: planWalls.map((w) => ({
      id: w.id,
      startX: px(w.a.x),
      startY: px(w.a.y),
      endX: px(w.b.x),
      endY: px(w.b.y),
      thickness: px(w.thickness || placeholder),
    })),
    doors: openings
      .filter((o) => o.type === 'door')
      .map((o, i) => ({ id: `door_${i + 1}`, x: px(o.at.x), y: px(o.at.y), width: px(o.width) })),
    windows: openings
      .filter((o) => o.type === 'window')
      .map((o, i) => ({ id: `window_${i + 1}`, x: px(o.at.x), y: px(o.at.y), width: px(o.width) })),
  }
  const canvas = detectionToCanvas(detection, { pixelsPerMetre: DXF_PIXELS_PER_METRE, wallHeight })
  if (!validateCanvasV2(canvas)) {
    throw new UnprocessableError('The drawing could not be turned into a plan.', 'INVALID_DXF')
  }
  // A new project's plan, in the default style (P5.6).
  const home = withDefaultStyle(legacyToHome({ canvas }).home)
  const level = home.levels[0]
  // Drawn thicknesses to 0.1 mm: a 100 mm wall is 0.1 m, not 0.0999999999
  // (float noise from the face distance and the px round trip).
  for (const w of level.walls) w.thickness = Math.round(w.thickness * 10_000) / 10_000
  const placed = level.openings.length
  if (placed < openings.length) {
    notes.push(
      `${openings.length - placed} doors or windows were not near a wall and were left out.`,
    )
  }

  // Single-line walls: exterior where one side is outside every room.
  const rooms = levelRooms(level)
  for (const w of level.walls) {
    if (!w.id.startsWith(SINGLE)) continue
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 }
    const l = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) || 1
    const n = { x: -(w.end.y - w.start.y) / l, y: (w.end.x - w.start.x) / l }
    const inside = (s: number) =>
      rooms.some((r) =>
        pointInPolygon(
          { x: mid.x + n.x * s * SIDE_PROBE_M, y: mid.y + n.y * s * SIDE_PROBE_M },
          r.polygon,
        ),
      )
    w.thickness = inside(1) && inside(-1) ? INTERIOR_THICKNESS_M : EXTERIOR_THICKNESS_M
  }
  if (kept.length > 0) {
    notes.push(
      `${kept.length} walls were drawn as single lines: they got a standard thickness ` +
        `(${EXTERIOR_THICKNESS_M} m outside, ${INTERIOR_THICKNESS_M} m inside).`,
    )
  }

  const labelLayers = new Set(mapping.labels)
  drawing.texts
    .filter((t) => labelLayers.has(t.layer))
    .forEach((t, i) =>
      level.labels.push({ id: `label_${i + 1}`, position: toPlan(t.at), text: t.text }),
    )

  const width = (box.maxX - box.minX) * k + 2 * MARGIN_M
  const height = (box.maxY - box.minY) * k + 2 * MARGIN_M
  return {
    home,
    board: { width: Math.ceil(px(width)), height: Math.ceil(px(height)) },
    notes,
  }
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const len = (l: Line): number => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y)

function dedupe(lines: Line[]): Line[] {
  const seen = new Set<string>()
  const key = (p: Pt) => `${Math.round(p.x * 1000)}:${Math.round(p.y * 1000)}`
  return lines.filter((l) => {
    const [p, q] = [key(l.a), key(l.b)].sort()
    const id = `${p}|${q}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

interface Axis {
  o: Pt
  u: Pt
  length: number
}
const axisOf = (l: Line): Axis => {
  const length = len(l)
  return { o: l.a, u: { x: (l.b.x - l.a.x) / length, y: (l.b.y - l.a.y) / length }, length }
}
const along = (ax: Axis, p: Pt) => (p.x - ax.o.x) * ax.u.x + (p.y - ax.o.y) * ax.u.y
// Signed distance of p from the axis line (left of the direction = positive).
const side = (ax: Axis, p: Pt) => (p.y - ax.o.y) * ax.u.x - (p.x - ax.o.x) * ax.u.y
const at = (ax: Axis, t: number, offset = 0): Pt => ({
  x: ax.o.x + ax.u.x * t - ax.u.y * offset,
  y: ax.o.y + ax.u.y * t + ax.u.x * offset,
})

type Interval = [number, number]

// `free` minus [lo, hi].
function cut(free: Interval[], lo: number, hi: number): Interval[] {
  return free.flatMap(([a, b]): Interval[] => {
    if (hi <= a || lo >= b) return [[a, b]]
    const out: Interval[] = []
    if (lo > a) out.push([a, lo])
    if (hi < b) out.push([hi, b])
    return out
  })
}

// Intervals in both lists.
function intersect(xs: Interval[], ys: Interval[]): Interval[] {
  const out: Interval[] = []
  for (const [a, b] of xs) {
    for (const [c, d] of ys) {
      const lo = Math.max(a, c)
      const hi = Math.min(b, d)
      if (hi > lo) out.push([lo, hi])
    }
  }
  return out
}

// Step 2: face pairs -> centre lines; the unpaired stretches come back as lines.
export function pairFaces(lines: Line[]): {
  walls: (Line & { thickness: number })[]
  singles: Line[]
} {
  const axes = lines.map(axisOf)
  const free: Interval[][] = axes.map((ax) => [[0, ax.length]])
  const candidates: { i: number; j: number; d: number }[] = []
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const [a, b] = [axes[i], axes[j]]
      if (Math.abs(a.u.x * b.u.y - a.u.y * b.u.x) >= PARALLEL_SIN) continue
      const d = Math.abs(side(a, at(b, b.length / 2)))
      if (d < MIN_THICKNESS_M || d > MAX_THICKNESS_M) continue
      const s = along(a, lines[j].a)
      const e = along(a, lines[j].b)
      if (Math.min(a.length, Math.max(s, e)) - Math.max(0, Math.min(s, e)) < MIN_OVERLAP_M) continue
      candidates.push({ i, j, d })
    }
  }
  candidates.sort((p, q) => p.d - q.d || p.i - q.i || p.j - q.j)

  const walls: (Line & { thickness: number })[] = []
  for (const { i, j, d } of candidates) {
    const [a, b] = [axes[i], axes[j]]
    // j's free stretches, measured along i.
    const toA = (t: number) => along(a, at(b, t))
    const jFree = free[j].map(([lo, hi]): Interval => {
      const [p, q] = [toA(lo), toA(hi)]
      return [Math.min(p, q), Math.max(p, q)]
    })
    const towards = Math.sign(side(a, at(b, b.length / 2)))
    for (const [lo, hi] of intersect(free[i], jFree)) {
      if (hi - lo < MIN_OVERLAP_M) continue
      walls.push({ a: at(a, lo, (towards * d) / 2), b: at(a, hi, (towards * d) / 2), thickness: d })
      free[i] = cut(free[i], lo, hi)
      const [p, q] = [along(b, at(a, lo)), along(b, at(a, hi))]
      free[j] = cut(free[j], Math.min(p, q), Math.max(p, q))
    }
  }
  const singles = axes.flatMap((ax, i) =>
    free[i]
      .filter(([lo, hi]) => hi - lo >= MIN_LINE_M)
      .map(([lo, hi]) => ({ a: at(ax, lo), b: at(ax, hi) })),
  )
  return { walls, singles }
}

// Step 4: a piece across the gap where an opening breaks a wall line: two
// pieces on one line, the opening (projected onto it) between them, the gap no
// wider than the opening + GAP_SLACK_M. The narrowest such gap wins.
export function fillGaps(walls: PlanWall[], openings: { at: Pt; width: number }[]): PlanWall[] {
  const added: PlanWall[] = []
  openings.forEach((o, n) => {
    let best: { w: PlanWall; from: Pt; to: Pt; gap: number } | undefined
    for (const w of walls) {
      const ax = axisOf(w)
      if (Math.abs(side(ax, o.at)) > o.width) continue // the opening is not by this line
      const t = along(ax, o.at)
      for (const v of walls) {
        if (v === w) continue
        const bx = axisOf(v)
        if (Math.abs(ax.u.x * bx.u.y - ax.u.y * bx.u.x) >= PARALLEL_SIN) continue
        if (Math.abs(side(ax, v.a)) > SAME_LINE_M || Math.abs(side(ax, v.b)) > SAME_LINE_M) continue
        const [s0, s1] = [along(ax, v.a), along(ax, v.b)].sort((x, y) => x - y)
        // The gap between w ([0, length] on its own axis) and v, on either side.
        const gap: Interval | null = s0 > ax.length ? [ax.length, s0] : s1 < 0 ? [s1, 0] : null
        if (!gap || t < gap[0] || t > gap[1]) continue
        const size = gap[1] - gap[0]
        if (size > o.width + GAP_SLACK_M) continue
        if (!best || size < best.gap)
          best = { w, from: at(ax, gap[0]), to: at(ax, gap[1]), gap: size }
      }
    }
    if (best) {
      const id = best.w.thickness ? `gap_${n + 1}` : `${SINGLE}gap_${n + 1}`
      added.push({ id, a: best.from, b: best.to, thickness: best.w.thickness })
    }
  })
  return added
}
