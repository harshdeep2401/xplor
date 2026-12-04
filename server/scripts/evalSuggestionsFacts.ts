// The suggestions eval (P6.0): furnish a fixed set of imported plans with a
// recommender and measure the result (services/recommender/layoutMetrics.ts),
// so recommenders are compared on the same rooms with the same yardstick.
//
// Each plan comes from Ai-service/eval/export_rooms.py: a labelled plan's
// detection (the vectorizer on the true mask), its named rooms and its true
// door widths, in image pixels. Here it goes through the real import (bridge →
// home document), at a scale set from its doors, with each named room's label
// dropped in (the app names a room by a label inside it). Then every
// suggestion of every room is added the way the editor adds it (one addItems
// command each, in the order offered; the rules may refuse one) and the
// furnished level is measured. Pure.
import {
  applyHomeCommand,
  homeToSceneV1,
  legacyToHome,
  levelRooms,
  pointInPolygon,
  roomTypeFromName,
  signedArea,
  withDefaultStyle,
  type HomeV1,
  type Item,
  type Label,
  type Point,
  type Style,
} from '@xplor/home'
import { detectionToCanvas, validateCanvasV2, validateDetectionV1 } from '../services/converter'
import type { DetectionV1 } from '../services/converter/types'
import type { Catalog } from '../services/catalogSeed'
import { assetRows } from '../services/catalogSeed'
import type { CatalogItem, Recommender, Suggestion } from '../services/recommender'
import { styleRank } from '../services/recommender/ruleBased'
import {
  layoutMetrics,
  type LayoutMetrics,
  type PlacedPiece,
  type Problem,
} from '../services/recommender/layoutMetrics'

// A door's usual clear width (metres): the plans state no scale, so the
// median labelled door sets it.
export const DOOR_WIDTH_M = 0.9
// More suggestions per room than the panel shows (8), so the whole kit counts.
export const EVAL_LIMIT = 20

export interface EvalPlan {
  detection: unknown
  rooms: { name: string; points: [number, number][] }[]
  doorWidths: number[]
}

export interface EvalInput {
  split?: string
  plans: Record<string, EvalPlan>
}

// Image pixels per metre from the doors' widths, or null without doors.
export function planScale(doorWidths: number[]): number | null {
  const widths = doorWidths.filter((w) => w > 0).sort((a, b) => a - b)
  if (!widths.length) return null
  const mid = widths.length >> 1
  const median = widths.length % 2 ? widths[mid] : (widths[mid - 1] + widths[mid]) / 2
  return median / DOOR_WIDTH_M
}

// A point inside a polygon: its vertex mean if inside, else the first inside
// point of a 20 × 20 scan of its bounds.
export function insidePoint(poly: Point[]): Point | null {
  const mean = {
    x: poly.reduce((s, p) => s + p.x, 0) / poly.length,
    y: poly.reduce((s, p) => s + p.y, 0) / poly.length,
  }
  if (pointInPolygon(mean, poly)) return mean
  const xs = poly.map((p) => p.x)
  const ys = poly.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  for (let j = 1; j < 20; j++) {
    for (let i = 1; i < 20; i++) {
      const p = { x: x0 + ((x1 - x0) * i) / 20, y: y0 + ((y1 - y0) * j) / 20 }
      if (pointInPolygon(p, poly)) return p
    }
  }
  return null
}

// The plan as the import stores it (default style), with its named rooms'
// labels, or null when it has no scale or breaks a contract.
export function importPlan(plan: EvalPlan): HomeV1 | null {
  const ppm = planScale(plan.doorWidths)
  if (!ppm || !validateDetectionV1(plan.detection)) return null
  const canvas = detectionToCanvas(plan.detection as DetectionV1, { pixelsPerMetre: ppm })
  if (!validateCanvasV2(canvas)) return null
  const home = withDefaultStyle(legacyToHome({ canvas }).home)
  // Biggest room first: where the import merges labelled rooms (no wall
  // between a living room and its hall), the first label inside names it.
  const named = plan.rooms
    .map((room) => ({
      name: room.name,
      poly: room.points.map(([x, y]) => ({ x: x / ppm, y: y / ppm })),
    }))
    .filter((room) => roomTypeFromName(room.name))
    .map((room) => ({ ...room, area: Math.abs(signedArea(room.poly)) }))
    .sort((a, b) => b.area - a.area)
  const labels: Label[] = named.flatMap((room, i) => {
    const at = insidePoint(room.poly)
    return at ? [{ id: `eval-label-${i}`, position: at, text: room.name }] : []
  })
  const [level, ...rest] = home.levels
  return { ...home, levels: [{ ...level, labels: [...level.labels, ...labels] }, ...rest] }
}

export interface Furnished {
  home: HomeV1
  pieces: PlacedPiece[]
  offered: number
  refused: number
  // Pieces of the home's style, and of another style (neither it nor the
  // simple kit: P5.4's ranking, styleRank 2).
  inStyle: number
  otherStyle: number
}

// How a room is furnished: every single suggestion one by one ('singles'),
// or first each of its groups with one click ("Add all": one addItems with
// every piece of the group, refused whole if one piece breaks a rule; P6.2),
// then the single pieces still offered once the groups are in ('groups').
export type FurnishMode = 'singles' | 'groups'

// Add every suggestion (or group), room by room in the order offered, as the
// editor does.
export function furnish(
  home: HomeV1,
  recommender: Recommender,
  catalog: CatalogItem[],
  style?: Style,
  mode: FurnishMode = 'singles',
): Furnished {
  const level = home.levels[0]
  const ask = (h: HomeV1) =>
    recommender.recommend({
      scene: homeToSceneV1(h),
      catalog,
      limit: EVAL_LIMIT,
      style: style ?? home.style,
    })
  let doc = home
  const pieces: PlacedPiece[] = []
  let offered = 0
  let refused = 0
  let inStyle = 0
  let otherStyle = 0
  let n = 0
  const itemOf = (s: Suggestion): Item | null => {
    const d = s.item.dimensions
    if (!d) return null
    const { position: p, rotationY } = s.placement
    return {
      id: `eval-item-${n++}`,
      name: s.item.name,
      kind: 'model',
      source: s.item.fileUrl,
      catalogId: s.item.id,
      baseSize: { x: d.x, y: d.y, z: d.z },
      position: { x: p.x, y: p.z, elevation: p.y - level.elevation },
      rotation: { x: 0, y: rotationY, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    }
  }
  // One addItems: all of `batch` or (refused, or a piece without a size) none.
  const add = (batch: Suggestion[], roomId: string) => {
    offered += batch.length
    const items = batch.map(itemOf)
    if (items.includes(null)) {
      refused += batch.length
      return
    }
    const applied = applyHomeCommand(doc, {
      type: 'addItems',
      levelId: level.id,
      items: items as Item[],
    })
    if (!applied.ok) {
      refused += batch.length
      return
    }
    doc = applied.doc
    batch.forEach((s, i) => {
      pieces.push({ itemId: items[i]!.id, role: s.role, roomId })
      const rank = styleRank(s.item, style ?? home.style)
      if (rank === 0) inStyle++
      if (rank === 2) otherStyle++
    })
  }
  if (mode === 'groups') {
    for (const room of ask(doc)) for (const g of room.groups) add(g.pieces, room.roomId)
  }
  // The single pieces (after the groups: asked again, as the panel does).
  for (const room of ask(doc)) for (const s of room.suggestions) add([s], room.roomId)
  return { home: doc, pieces, offered, refused, inStyle, otherStyle }
}

// Per role: pieces placed and the problems they had (layoutMetrics' `problems`).
export interface RoleTally {
  pieces: number
  door: number
  window: number
  clearance: number
  unreachable: number
}

export interface PlanRow extends Omit<LayoutMetrics, 'problems'> {
  plan: string
  recommender: string
  offered: number
  refused: number
  inStyle: number
  otherStyle: number
  ms: number
  roles: Record<string, RoleTally>
}

const emptyTally = (): RoleTally => ({
  pieces: 0,
  door: 0,
  window: 0,
  clearance: 0,
  unreachable: 0,
})

// Pieces and problems per role, for one plan.
export function tallyRoles(pieces: PlacedPiece[], problems: Problem[]): Record<string, RoleTally> {
  const out: Record<string, RoleTally> = {}
  for (const p of pieces) (out[p.role] ??= emptyTally()).pieces++
  for (const p of problems) (out[p.role] ??= emptyTally())[p.kind]++
  return out
}

export interface EvalOutput {
  split?: string
  // Plans that could not be imported (no doors for a scale, or a broken contract).
  skipped: string[]
  rows: PlanRow[]
  summary: Record<string, Summary>
}

// Totals over the plans, and the rates the report leads with (0–1).
export interface Summary {
  plans: number
  rooms: number
  offered: number
  refused: number
  pieces: number
  conflicts: number
  essentials: number
  roomsComplete: number
  blockedDoors: number
  blockedWindows: number
  clearanceMisses: number
  unreachable: number
  doorsCut: number
  facingOk: number
  // Share of the pieces in the home's style / in another style (P6.4).
  inStyle: number
  otherStyle: number
  msPerPlan: number
  roles: Record<string, RoleTally>
}

const rate = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 10000) / 10000 : 0

export function summarize(rows: PlanRow[]): Summary {
  const sum = (key: keyof PlanRow) => rows.reduce((s, r) => s + (r[key] as number), 0)
  const roles: Record<string, RoleTally> = {}
  for (const row of rows) {
    for (const [role, t] of Object.entries(row.roles)) {
      const total = (roles[role] ??= emptyTally())
      for (const k of Object.keys(t) as (keyof RoleTally)[]) total[k] += t[k]
    }
  }
  return {
    plans: rows.length,
    rooms: sum('rooms'),
    offered: sum('offered'),
    refused: sum('refused'),
    pieces: sum('pieces'),
    conflicts: sum('conflicts'),
    essentials: rate(sum('essentialsMet'), sum('essentialsWanted')),
    roomsComplete: rate(sum('roomsComplete'), sum('rooms')),
    blockedDoors: rate(sum('blockedDoors'), sum('doors')),
    blockedWindows: rate(sum('blockedWindows'), sum('windows')),
    clearanceMisses: rate(sum('clearanceMisses'), sum('clearanceChecks')),
    unreachable: rate(sum('unreachable'), sum('accessChecks')),
    doorsCut: rate(sum('doorsCut'), sum('passableDoors')),
    facingOk: rate(sum('facingOk'), sum('facingPairs')),
    inStyle: rate(sum('inStyle'), sum('pieces')),
    otherStyle: rate(sum('otherStyle'), sum('pieces')),
    msPerPlan: rows.length ? Math.round(sum('ms') / rows.length) : 0,
    roles,
  }
}

// The catalog as the recommender sees it, straight from the catalog files
// (the same rows seed:assets writes), so the eval needs no database.
export function catalogItems(catalogs: Catalog[]): CatalogItem[] {
  return catalogs.flatMap((c) =>
    assetRows(c).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      fileUrl: row.fileUrl,
      thumbnailUrl: row.thumbnailUrl,
      dimensions: row.metadata.dimensions ?? null,
      roomTypes: row.metadata.roomTypes ?? [],
      tags: row.metadata.tags ?? [],
      placement: row.metadata.placement ?? 'floor',
      styles: row.metadata.styles ?? [],
      credit: row.metadata.credit ?? null,
    })),
  )
}

// A row's name: the recommender's, with ' groups' for the groups mode.
export const runName = (recommender: Recommender, mode: FurnishMode) =>
  mode === 'groups' ? `${recommender.name} groups` : recommender.name

export function evalSuggestions(
  input: EvalInput,
  recommenders: Recommender[],
  catalog: CatalogItem[],
  now: () => number = () => performance.now(),
  modes: FurnishMode[] = ['singles'],
): EvalOutput {
  const skipped: string[] = []
  const rows: PlanRow[] = []
  for (const name of Object.keys(input.plans).sort()) {
    const home = importPlan(input.plans[name])
    if (!home) {
      skipped.push(name)
      continue
    }
    const before = home.levels[0]
    const rooms = levelRooms(before)
    for (const recommender of recommenders) {
      for (const mode of modes) {
        const started = now()
        const done = furnish(home, recommender, catalog, undefined, mode)
        const ms = Math.round(now() - started)
        const { problems, ...measured } = layoutMetrics(
          before,
          done.home.levels[0],
          rooms,
          done.pieces,
        )
        rows.push({
          plan: name,
          recommender: runName(recommender, mode),
          offered: done.offered,
          refused: done.refused,
          inStyle: done.inStyle,
          otherStyle: done.otherStyle,
          ms,
          ...measured,
          roles: tallyRoles(done.pieces, problems),
        })
      }
    }
  }
  const summary: Record<string, Summary> = {}
  for (const r of recommenders) {
    for (const mode of modes) {
      const name = runName(r, mode)
      summary[name] = summarize(rows.filter((x) => x.recommender === name))
    }
  }
  return { ...(input.split ? { split: input.split } : {}), skipped, rows, summary }
}
