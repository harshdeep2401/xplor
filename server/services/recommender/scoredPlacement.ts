import { BODY_HEIGHT, BODY_RADIUS } from '@xplor/home'
import type { Vec2 } from '../converter/types'
import { pointInPolygon } from '../converter/roomSemantics'
import {
  type Box,
  add,
  collides,
  distanceToSegment,
  dot,
  frontOf,
  insideRoom,
  local,
  rightOf,
  scale,
} from './geometry'
import {
  type RoomSpace,
  anchoredCandidates,
  blocked,
  boxAt,
  centreCandidates,
  isFlat,
  toPlacement,
  wallCandidates,
} from './placement'
import { type PlaceRequest, type Placer, rulesRecommender } from './ruleBased'
import type { Placement } from './types'

// rules-v2's placement (P6.1): every candidate spot of a piece is scored, and
// the best one that keeps the room walkable wins. Same kits and roles as v1;
// v1 takes the FIRST spot that fits, so tall pieces end up under windows,
// pieces face each other at arm's length and small rooms fill until pieces
// can't be reached. Here each spot pays for:
//   - blocking a window (counting what will stand on the piece: the lamp on a nightstand);
//   - missing its own free floor (in front of a wardrobe, along a bed's side);
//   - standing on another piece's free floor (unless it belongs there: the chair at the desk);
//   - a TV stand and sofa that don't face each other; little room in front of a sofa.
// Then a walk grid (the walker's radius, on a 0.1 m grid) checks the room's
// doors stay connected and every piece can still be walked up to. With
// `strict`, a spot that breaks a rule is refused (the recommender tries a
// smaller variant, or leaves an optional piece out); otherwise the least bad
// spot is taken (must-haves). Deterministic: candidates come in a fixed order
// and ties keep it.

// The free floor a piece needs to be used: which sides, how deep, and which
// roles may stand there. v2's own design rules: the eval's yardstick
// (layoutMetrics.ts) is kept separate on purpose; these are 0.1 m deeper.
export interface Need {
  sides: 'front' | 'back' | 'frontAndBack' | 'bedSide'
  depth: number
  partners?: string[]
}
export const NEEDS: Record<string, Need> = {
  bed: { sides: 'bedSide', depth: 0.6, partners: ['nightstand', 'tableLamp', 'rug'] },
  wardrobe: { sides: 'front', depth: 0.8 },
  desk: {
    sides: 'front',
    depth: 0.8,
    partners: ['officeChair', 'monitor', 'keyboard', 'deskLamp', 'rug'],
  },
  sofa: { sides: 'front', depth: 0.7, partners: ['coffeeTable', 'rug'] },
  armchair: { sides: 'front', depth: 0.6, partners: ['coffeeTable', 'rug'] },
  diningTable: { sides: 'frontAndBack', depth: 0.9, partners: ['diningChair', 'rug'] },
  diningChair: { sides: 'back', depth: 0.5 },
  fridge: { sides: 'front', depth: 0.8 },
  stove: { sides: 'front', depth: 0.8 },
  kitchenSink: { sides: 'front', depth: 0.7 },
  baseCabinet: { sides: 'front', depth: 0.7 },
  washer: { sides: 'front', depth: 0.8 },
  toilet: { sides: 'front', depth: 0.7 },
  basin: { sides: 'front', depth: 0.7 },
  bathtub: { sides: 'front', depth: 0.7 },
  shower: { sides: 'front', depth: 0.7 },
  bookcase: { sides: 'front', depth: 0.6 },
  sideboard: { sides: 'front', depth: 0.6 },
  console: { sides: 'front', depth: 0.5 },
}

// What will stand on a piece later (metres above its top), counted when it's
// kept clear of a window.
export const CARRIES_M: Record<string, number> = {
  nightstand: 0.45,
  desk: 0.45,
  tvStand: 0.65,
  baseCabinet: 0.35,
}

// A broken rule. A clean spot costs less than this.
export const BREAK = 1
// A piece taller than a window's sill by more than this hides it.
const OVER_SILL_M = 0.1
// Higher off the floor than this, a piece leaves the floor free (wall cabinets, mirrors).
const FLOOR_TOP_M = 1.2
// A sofa wants this much floor in front of it (coffee table, a path, the TV).
const SOFA_VIEW_M = 2.2
// A TV stand and its sofa face each other within this angle.
const FACING_COS = Math.cos(Math.PI / 6)
// The walk grid's step, and how many of the best spots it checks per piece.
const GRID_M = 0.1
const WALK_CHECKS = 40
// Floor spots tried for pieces placed in the middle (dining tables, rugs).
const CENTRE_SPOTS = 200

const blocksFloor = (b: Box) => !isFlat(b) && b.y0 < FLOOR_TOP_M
const blocksWalker = (b: Box) => !isFlat(b) && b.y0 < BODY_HEIGHT && b.y1 > 0

// A rectangle in a box's own frame (x across, z forward), floor to head height.
function zone(b: Box, x0: number, x1: number, z0: number, z1: number): Box {
  return {
    centre: local(b, (x0 + x1) / 2, (z0 + z1) / 2),
    angle: b.angle,
    hw: (x1 - x0) / 2,
    hd: (z1 - z0) / 2,
    y0: 0,
    y1: BODY_HEIGHT,
  }
}

// The floor a piece needs: all of `zones`, or (bed sides) any one of them.
export function needZones(b: Box, n: Need): { zones: Box[]; all: boolean } {
  const { hw, hd } = b
  const d = n.depth
  const front = zone(b, -hw, hw, hd, hd + d)
  const back = zone(b, -hw, hw, -hd - d, -hd)
  switch (n.sides) {
    case 'front':
      return { zones: [front], all: true }
    case 'back':
      return { zones: [back], all: true }
    case 'frontAndBack':
      return { zones: [front, back], all: true }
    case 'bedSide': {
      // The long sides, leaving the head end (nightstands) out.
      const from = Math.min(hd, -hd + 0.5)
      return { zones: [zone(b, hw, hw + d, from, hd), zone(b, -hw - d, -hw, from, hd)], all: false }
    }
  }
}

// Where someone stands to use a piece: in front (middle or past a corner),
// behind (a chair), or beside (a bed). Any one reachable is enough.
export function accessSpots(b: Box, n: Need): Vec2[] {
  const o = BODY_RADIUS + 0.05
  const { hw, hd } = b
  const front = [local(b, 0, hd + o), local(b, hw + o, hd + o), local(b, -hw - o, hd + o)]
  const back = [local(b, 0, -hd - o), local(b, hw + o, -hd - o), local(b, -hw - o, -hd - o)]
  switch (n.sides) {
    case 'front':
      return front
    case 'back':
      return back
    case 'frontAndBack':
      return [...front, ...back]
    case 'bedSide':
      return [local(b, hw + o, 0), local(b, -hw - o, 0)]
  }
}

const sameBox = (a: Box, b: Box) =>
  Math.abs(a.centre.x - b.centre.x) < 1e-3 &&
  Math.abs(a.centre.z - b.centre.z) < 1e-3 &&
  Math.abs(a.hw - b.hw) < 1e-3 &&
  Math.abs(a.hd - b.hd) < 1e-3 &&
  Math.abs(a.y0 - b.y0) < 1e-3

// Is a zone inside the room and clear of every floor-blocking piece but `except`?
function zoneClear(z: Box, space: RoomSpace, near: Box[], except: Box[]): boolean {
  return (
    insideRoom(z, space.polygon, space.wallMargin) &&
    !near.some((o) => blocksFloor(o) && !except.some((e) => sameBox(e, o)) && collides(z, o, 0))
  )
}

// Does a piece (with what will stand on it) hide a window?
export function blocksWindow(b: Box, carries: number, windows: RoomSpace['windows']): boolean {
  if (isFlat(b)) return false
  const top = b.y1 + carries
  return windows.some((w) => top > w.sill + OVER_SILL_M && collides(b, w.zone, 0))
}

// Free floor straight ahead of a piece's front, to the room's edge.
export function viewDepth(b: Box, polygon: Vec2[], margin: number): number {
  const from = local(b, 0, b.hd)
  const f = frontOf(b.angle)
  let best = Infinity
  for (let i = 0; i < polygon.length; i++) {
    const s = polygon[i]
    const e = polygon[(i + 1) % polygon.length]
    const ex = e.x - s.x
    const ez = e.z - s.z
    const den = f.x * ez - f.z * ex
    if (Math.abs(den) < 1e-9) continue
    const wx = s.x - from.x
    const wz = s.z - from.z
    const t = (wx * ez - wz * ex) / den
    const u = (wx * f.z - wz * f.x) / den
    if (t > 1e-6 && u >= 0 && u <= 1) best = Math.min(best, t)
  }
  return Number.isFinite(best) ? best - margin : 0
}

// --- The walk grid -------------------------------------------------------

// Cells over the room's bounds: where a walker's centre may stand (inside the
// room, clear of its walls), and how many placed pieces block each cell.
interface Grid {
  x0: number
  z0: number
  nx: number
  nz: number
  open: Uint8Array
  blockedBy: Uint16Array
}

const grids = new WeakMap<RoomSpace, Grid>()

// Calls `fn` with every cell a walker can't use with `b` in the room.
function cellsUnder(g: Grid, b: Box, fn: (k: number) => void) {
  const r = BODY_RADIUS - 1e-3
  const reach = Math.hypot(b.hw, b.hd) + r
  const i0 = Math.max(0, Math.floor((b.centre.x - reach - g.x0) / GRID_M))
  const i1 = Math.min(g.nx - 1, Math.ceil((b.centre.x + reach - g.x0) / GRID_M))
  const j0 = Math.max(0, Math.floor((b.centre.z - reach - g.z0) / GRID_M))
  const j1 = Math.min(g.nz - 1, Math.ceil((b.centre.z + reach - g.z0) / GRID_M))
  const right = rightOf(b.angle)
  const front = frontOf(b.angle)
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const d = { x: g.x0 + i * GRID_M - b.centre.x, z: g.z0 + j * GRID_M - b.centre.z }
      const ex = Math.max(0, Math.abs(dot(d, right)) - b.hw)
      const ez = Math.max(0, Math.abs(dot(d, front)) - b.hd)
      if (Math.hypot(ex, ez) < r) fn(j * g.nx + i)
    }
  }
}

// What a light may hang low over.
const HANG_OVER = new Set(['diningTable', 'coffeeTable', 'bed'])

// Every cell `b` would take from a walker is taken already (or never was free).
function overBlockedFloor(g: Grid, b: Box): boolean {
  let free = false
  cellsUnder(g, b, (k) => {
    if (g.open[k] && !g.blockedBy[k]) free = true
  })
  return !free
}

function gridFor(space: RoomSpace): Grid {
  const known = grids.get(space)
  if (known) return known
  const xs = space.polygon.map((p) => p.x)
  const zs = space.polygon.map((p) => p.z)
  const x0 = Math.min(...xs)
  const z0 = Math.min(...zs)
  const nx = Math.max(1, Math.ceil((Math.max(...xs) - x0) / GRID_M) + 1)
  const nz = Math.max(1, Math.ceil((Math.max(...zs) - z0) / GRID_M) + 1)
  const open = new Uint8Array(nx * nz)
  const clearOfWalls = space.wallMargin + BODY_RADIUS - 0.02 - 1e-3
  const poly = space.polygon
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const p = { x: x0 + i * GRID_M, z: z0 + j * GRID_M }
      if (!pointInPolygon(p, poly)) continue
      let ok = true
      for (let k = 0; k < poly.length && ok; k++)
        ok = distanceToSegment(p, poly[k], poly[(k + 1) % poly.length]) >= clearOfWalls
      if (ok) open[j * nx + i] = 1
    }
  }
  const g: Grid = { x0, z0, nx, nz, open, blockedBy: new Uint16Array(nx * nz) }
  for (const o of space.obstacles) if (blocksWalker(o)) cellsUnder(g, o, (k) => g.blockedBy[k]++)
  grids.set(space, g)
  return g
}

// Connected parts of the free cells (4-neighbours), with `extra` blocked too;
// -1 where a walker can't stand. Also the size of each part.
function parts(g: Grid, extra: Uint8Array | null): { part: Int32Array; size: number[] } {
  const part = new Int32Array(g.nx * g.nz).fill(-1)
  const size: number[] = []
  const free = (k: number) => g.open[k] && !g.blockedBy[k] && !(extra && extra[k])
  const stack: number[] = []
  for (let start = 0; start < part.length; start++) {
    if (part[start] >= 0 || !free(start)) continue
    const id = size.length
    let n = 0
    part[start] = id
    stack.push(start)
    while (stack.length) {
      const k = stack.pop()!
      n++
      const i = k % g.nx
      for (const m of [
        i > 0 ? k - 1 : -1,
        i < g.nx - 1 ? k + 1 : -1,
        k - g.nx,
        k + g.nx < part.length ? k + g.nx : -1,
      ]) {
        if (m >= 0 && part[m] < 0 && free(m)) {
          part[m] = id
          stack.push(m)
        }
      }
    }
    size.push(n)
  }
  return { part, size }
}

function partsNear(g: Grid, part: Int32Array, p: Vec2, reach = 0.15): Set<number> {
  const out = new Set<number>()
  const steps = Math.ceil(reach / GRID_M)
  const ci = Math.round((p.x - g.x0) / GRID_M)
  const cj = Math.round((p.z - g.z0) / GRID_M)
  for (let j = cj - steps; j <= cj + steps; j++) {
    for (let i = ci - steps; i <= ci + steps; i++) {
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) continue
      const id = part[j * g.nx + i]
      if (id >= 0) out.add(id)
    }
  }
  return out
}

// The room's main floor (the part by the most doors; the biggest part in a
// room without one), how many doors open onto it, and which of `pieces`
// (each a list of access spots) can be walked up to from it.
function walkFacts(
  g: Grid,
  extra: Uint8Array | null,
  doorSpots: Vec2[],
  pieces: Vec2[][],
): { doors: number; reached: boolean[] } {
  const { part, size } = parts(g, extra)
  const sides = doorSpots.map((s) => partsNear(g, part, s))
  const count = new Map<number, number>()
  for (const side of sides) for (const id of side) count.set(id, (count.get(id) ?? 0) + 1)
  let main = -1
  for (const [id, n] of count) {
    const best = count.get(main) ?? 0
    if (n > best || (n === best && id < main)) main = id
  }
  if (main < 0) main = size.reduce((best, n, id) => (n > (size[best] ?? -1) ? id : best), -1)
  return {
    doors: sides.filter((s) => s.has(main)).length,
    reached: pieces.map((spots) => main >= 0 && spots.some((s) => partsNear(g, part, s).has(main))),
  }
}

// --- Candidates and their cost -------------------------------------------

function candidates(req: PlaceRequest, fitsHere: (b: Box) => boolean): Box[] {
  const { role, size, space, anchors } = req
  const mode = role.mode
  switch (mode.kind) {
    case 'wall':
      return wallCandidates(size, space, mode.y0 ?? 0).filter(fitsHere)
    case 'centre':
      return centreCandidates(size, space, 0, GRID_M, CENTRE_SPOTS, size.y >= 0.05)
    case 'door': {
      const atDoors = space.doors
        .map((d) =>
          boxAt(
            add(d.at, scale(d.inward, space.wallMargin + size.z / 2 + 0.02)),
            Math.atan2(d.inward.x, d.inward.z),
            size,
            0,
          ),
        )
        .filter(fitsHere)
      return atDoors.length ? atDoors : centreCandidates(size, space, 0, GRID_M, 1)
    }
    case 'ceiling':
      return centreCandidates(size, space, Math.max(0, space.ceiling - size.y), GRID_M, 1)
    default: {
      const near = anchors.flatMap((a) => anchoredCandidates(mode, a, size).filter(fitsHere))
      if (near.length) return near
      if (mode.kind === 'beside') return wallCandidates(size, space, 0).filter(fitsHere)
      if (mode.kind === 'above' && anchors.length === 0)
        return wallCandidates(size, space, mode.y0(0.9)).filter(fitsHere)
      return []
    }
  }
}

// What a spot costs: BREAK per broken rule, plus small preferences.
function costOf(
  b: Box,
  req: PlaceRequest,
  near: Box[],
  reserved: { zones: Box[]; partners: Set<string> }[],
): number {
  const { role, space, placed } = req
  let cost = 0
  if (blocksWindow(b, CARRIES_M[role.id] ?? 0, space.windows)) cost += BREAK
  if (blocksFloor(b)) {
    const need = NEEDS[role.id]
    if (need) {
      const partners = (need.partners ?? []).flatMap((r) => placed.get(r) ?? [])
      const { zones, all } = needZones(b, need)
      const clear = zones.map((z) => zoneClear(z, space, near, partners))
      if (all ? clear.includes(false) : !clear.includes(true)) cost += BREAK
    }
    for (const r of reserved) {
      if (r.partners.has(role.id)) continue
      if (r.zones.every((z) => collides(b, z, 0))) cost += BREAK
    }
  }
  if (role.mode.kind === 'wall' && role.mode.faceRole) {
    const target = placed.get(role.mode.faceRole)?.[0]
    if (target) {
      const d = { x: target.centre.x - b.centre.x, z: target.centre.z - b.centre.z }
      const len = Math.hypot(d.x, d.z) || 1
      const looks = dot(frontOf(b.angle), d) / len
      const back = -dot(frontOf(target.angle), d) / len
      if (looks < FACING_COS || back < FACING_COS) cost += BREAK
      cost += 0.25 * (2 - looks - back)
    }
  }
  if (role.id === 'sofa') {
    const depth = viewDepth(b, space.polygon, space.wallMargin)
    cost += Math.min(0.6, Math.max(0, SOFA_VIEW_M - depth) * 0.4)
  }
  return cost + (req.prefer?.(b) ?? 0)
}

// The floor other pieces in the room need, still clear now (for a bed, its
// clear sides): a new piece may not cover all of it.
function reservedFloor(req: PlaceRequest, near: Box[]): { zones: Box[]; partners: Set<string> }[] {
  const out: { zones: Box[]; partners: Set<string> }[] = []
  for (const [role, boxes] of req.placed) {
    const need = NEEDS[role]
    if (!need) continue
    const partners = new Set(need.partners ?? [])
    const partnerBoxes = [...partners].flatMap((r) => req.placed.get(r) ?? [])
    for (const b of boxes) {
      const { zones, all } = needZones(b, need)
      const others = near.filter((o) => !sameBox(o, b))
      const clear = zones.filter((z) => zoneClear(z, req.space, others, partnerBoxes))
      if (!clear.length) continue
      // All needed: covering any one breaks it; any one: covering every clear one does.
      if (all) for (const z of clear) out.push({ zones: [z], partners })
      else out.push({ zones: clear, partners })
    }
  }
  return out
}

function nearRoom(space: RoomSpace): Box[] {
  const xs = space.polygon.map((p) => p.x)
  const zs = space.polygon.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return space.obstacles.filter((o) => {
    const r = Math.hypot(o.hw, o.hd) + 1
    return o.centre.x > x0 - r && o.centre.x < x1 + r && o.centre.z > z0 - r && o.centre.z < z1 + r
  })
}

function commit(box: Box, space: RoomSpace): Placement {
  const g = grids.get(space)
  if (g && blocksWalker(box)) cellsUnder(g, box, (k) => g.blockedBy[k]++)
  space.obstacles.push(box)
  return toPlacement(box)
}

export function placeScored(req: PlaceRequest): Placement | null {
  const { role, space, strict } = req
  const near = nearRoom(space)
  const fitsHere = (b: Box) =>
    insideRoom(b, space.polygon, space.wallMargin) && !blocked(b, near) && !blocked(b, space.zones)

  if (role.mode.kind === 'ceiling') {
    // Nearest the room's centre. A light hanging into head height is in the
    // way of walking there; it may hang centred over a table or a bed, where
    // nobody walks anyway (P6.4: so a long pendant of the home's style isn't
    // swapped for a short one of another).
    const [centre] = candidates(req, fitsHere)
    if (centre && (!strict || !blocksWalker(centre))) return commit(centre, space)
    if (!strict) return null
    const y0 = Math.max(0, space.ceiling - req.size.y)
    const box = [...HANG_OVER]
      .flatMap((r) => req.placed.get(r) ?? [])
      .map((o) => boxAt(o.centre, o.angle, req.size, y0))
      .find((b) => fitsHere(b) && overBlockedFloor(gridFor(space), b))
    return box ? commit(box, space) : null
  }

  const reserved = reservedFloor(req, near)
  const scored = candidates(req, fitsHere)
    .map((b, i) => ({ b, i, cost: costOf(b, req, near, reserved) }))
    .sort((a, b) => a.cost - b.cost || a.i - b.i)
  if (!scored.length) return null

  // The walk check: doors that open onto the room's main floor, and pieces
  // that can be walked up to, stay so with the new piece.
  const g = gridFor(space)
  const doorSpots = space.doors.map((d) => add(d.at, scale(d.inward, space.wallMargin + 0.3)))
  const others: Vec2[][] = []
  for (const [r, boxes] of req.placed) {
    const need = NEEDS[r]
    if (need)
      for (const b of boxes) if (!isFlat(b) && b.y0 < 0.05) others.push(accessSpots(b, need))
  }
  const before = walkFacts(g, null, doorSpots, others)
  const stillReached = others.filter((_, k) => before.reached[k])
  const ownNeed = NEEDS[role.id]
  const extra = new Uint8Array(g.nx * g.nz)
  const walkable = (b: Box): boolean => {
    if (!blocksWalker(b)) return true
    const marked: number[] = []
    cellsUnder(g, b, (k) => {
      extra[k] = 1
      marked.push(k)
    })
    const own = ownNeed && b.y0 < 0.05 ? [accessSpots(b, ownNeed)] : []
    const after = walkFacts(g, extra, doorSpots, [...stillReached, ...own])
    for (const k of marked) extra[k] = 0
    return after.doors >= before.doors && after.reached.every(Boolean)
  }

  // Room left for the must-haves still to come (one spot each, their
  // smallest variant): the toilet may not take the basin's only wall.
  // Its spots with `extra` in the room too; null = nothing to check (its
  // anchor isn't there yet).
  type Later = PlaceRequest['later'][number]
  const spotsFor = (next: Later, extra: Box | null): Box[] | null => {
    const anchors = next.role.anchor
      ? [
          ...(extra && next.role.anchor === role.id ? [extra] : []),
          ...(req.placed.get(next.role.anchor) ?? []),
        ]
      : []
    const needsAnchor = ['on', 'around', 'front'].includes(next.role.mode.kind)
    if (needsAnchor && !anchors.length) return null
    if (extra) space.obstacles.push(extra)
    const nearToo = extra ? [...near, extra] : near
    const fitsToo = (x: Box) =>
      insideRoom(x, space.polygon, space.wallMargin) &&
      !blocked(x, nearToo) &&
      !blocked(x, space.zones)
    const spots = candidates({ ...req, role: next.role, size: next.size, anchors }, fitsToo)
    if (extra) space.obstacles.pop()
    return spots
  }
  const roomFor = (next: Later, extra: Box | null): boolean => {
    const spots = spotsFor(next, extra)
    return spots === null || spots.length > 0
  }
  // Its spots as the room is now, worked out once (P6.4: speed). A spot the
  // new piece doesn't cover stays good, so that answers most checks; only a
  // "no" is worked out again in full, unless the spots are a wall's (a fixed
  // list, only filtered: with the new piece there are none). Same answers.
  const spotsNow = new Map<Later, Box[] | null>()
  const nowOf = (next: Later): Box[] | null => {
    if (!spotsNow.has(next)) spotsNow.set(next, spotsFor(next, null))
    return spotsNow.get(next)!
  }
  const roomWith = (next: Later, b: Box): boolean => {
    if (next.role.anchor === role.id) return roomFor(next, b)
    const spots = nowOf(next)
    if (spots === null || spots.some((x) => !blocked(x, [b]))) return true
    return next.role.mode.kind === 'wall' ? false : roomFor(next, b)
  }
  // Only the ones that fit now count (a shower too big for the room doesn't).
  const later = req.later.filter((next) => {
    if (next.role.anchor === role.id) return true
    const spots = nowOf(next)
    return spots === null || spots.length > 0
  })
  const leavesRoom = (b: Box): boolean => later.every((next) => roomWith(next, b))

  // Best first: clean (strict), walkable, leaving room; a must-have that
  // can't have all of it takes what it can, in that order.
  let roomy: Box | null = null
  let walk: Box | null = null
  for (const s of scored.slice(0, WALK_CHECKS)) {
    if (strict && s.cost >= BREAK) break
    const w = walkable(s.b)
    const r = leavesRoom(s.b)
    if (w && r) return commit(s.b, space)
    if (r) roomy ??= s.b
    if (w) walk ??= s.b
  }
  if (strict) return null
  return commit(roomy ?? walk ?? scored[0].b, space)
}

export const scoredPlacer: Placer = { canBeStrict: true, place: placeScored }

// rules-v2: v1's kits and roles, placed by score.
export const scoredRecommender = rulesRecommender('rules-v2', scoredPlacer)
