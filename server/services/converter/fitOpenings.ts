import type { CanvasV2, CanvasV2Opening, CanvasV2Wall } from './types'

// Detected doors and windows, fitted onto the wall they belong to (the detection
// bridge only, after normalizeCanvas attached each to its nearest wall). An
// opening must lie within its wall (home-v1's rule), but a detected one can
// overhang: the bridge splits walls at T-junctions, so a cut can fall under a
// window, and a blob measured a little long can pass a wall's end.
//
// For each opening, the candidates are its wall and the pieces of the same wall
// line (collinear, on the same line) that it overlaps. If it fits on one, it moves
// onto the candidate where the smallest shift makes it fit; if it fits on none, it
// goes on the candidate it overlaps most and shrinks to that piece's length.
// Openings that already fit are left exactly as they are. Pure, deterministic,
// canvas pixels.

// Pieces count as one line within this angle and this distance (px) off it.
const SAME_LINE_SIN = Math.sin((5 * Math.PI) / 180)
const SAME_LINE_PX = 1.5
const EPS = 1e-6

interface Axis {
  ox: number
  oy: number
  ux: number
  uy: number
  length: number
}

const axisOf = (w: CanvasV2Wall): Axis => {
  const dx = w.end.x - w.start.x
  const dy = w.end.y - w.start.y
  const length = Math.hypot(dx, dy)
  return { ox: w.start.x, oy: w.start.y, ux: dx / length, uy: dy / length, length }
}

const along = (a: Axis, x: number, y: number): number => (x - a.ox) * a.ux + (y - a.oy) * a.uy
const across = (a: Axis, x: number, y: number): number =>
  Math.abs((x - a.ox) * a.uy - (y - a.oy) * a.ux)

function sameLine(a: Axis, w: CanvasV2Wall): boolean {
  const b = axisOf(w)
  return (
    Math.abs(a.ux * b.uy - a.uy * b.ux) < SAME_LINE_SIN &&
    across(a, w.start.x, w.start.y) <= SAME_LINE_PX &&
    across(a, w.end.x, w.end.y) <= SAME_LINE_PX
  )
}

export function fitOpenings(canvas: CanvasV2): CanvasV2 {
  const walls = canvas.walls.filter((w) => !w.curvature && axisOf(w).length > 0)
  const byId = new Map(walls.map((w) => [w.id, w]))
  const openings = (canvas.openings ?? []).map((o) => fitOne(o, byId.get(o.wallId), walls))
  return { ...canvas, openings }
}

function fitOne(
  o: CanvasV2Opening,
  wall: CanvasV2Wall | undefined,
  walls: CanvasV2Wall[],
): CanvasV2Opening {
  if (!wall) return o
  const axis = axisOf(wall)
  const centre = o.offset * axis.length
  const half = o.width / 2
  if (centre - half >= -EPS && centre + half <= axis.length + EPS) return o

  // Candidates as intervals along this wall's axis.
  const span = [centre - half, centre + half]
  const candidates = walls
    .filter((w) => w === wall || sameLine(axis, w))
    .map((w) => {
      const a = along(axis, w.start.x, w.start.y)
      const b = along(axis, w.end.x, w.end.y)
      return { wall: w, lo: Math.min(a, b), hi: Math.max(a, b) }
    })
    .filter((c) => c.wall === wall || (c.hi > span[0] && c.lo < span[1]))

  let best: { wall: CanvasV2Wall; at: number; width: number; cost: number } | undefined
  for (const c of candidates) {
    if (c.hi - c.lo + EPS < o.width) continue
    const at = Math.min(Math.max(centre, c.lo + half), c.hi - half)
    const cost = Math.abs(at - centre)
    if (!best || cost < best.cost) best = { wall: c.wall, at, width: o.width, cost }
  }
  if (!best) {
    // Fits nowhere: the piece it overlaps most, shrunk to fit.
    const overlap = (c: { lo: number; hi: number }) =>
      Math.min(c.hi, span[1]) - Math.max(c.lo, span[0])
    const c = candidates.reduce((x, y) => (overlap(y) > overlap(x) ? y : x))
    best = { wall: c.wall, at: (c.lo + c.hi) / 2, width: c.hi - c.lo, cost: 0 }
  }

  // Back to the chosen wall's own start -> end parameter.
  const target = axisOf(best.wall)
  const x = axis.ox + axis.ux * best.at
  const y = axis.oy + axis.uy * best.at
  const offset = Math.min(1, Math.max(0, along(target, x, y) / target.length))
  return { ...o, wallId: best.wall.id, offset, width: best.width }
}
