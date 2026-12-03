import {
  BODY_RADIUS,
  FLAT_HEIGHT,
  boundsOf,
  convexOverlap,
  isFreeSpot,
  itemSolid,
  levelConflicts,
  levelRooms,
  pointAlongWall,
  pointInPolygon,
  walkObstacles,
  wallLength,
  type Item,
  type Level,
  type Point,
  type Polygon,
  type RoomFact,
  type RoomType,
} from '@xplor/home'

// How good a furnished layout is, as rule violations and coverage (P6.0): the
// yardstick the suggestions eval (scripts/evalSuggestions.ts) applies to every
// recommender's result, so v1 and v2 are measured the same way. It judges the
// pieces a recommender added (`pieces`), on the level they were added to.
// Independent of the recommenders' own rules on purpose. Pure.

// What a room of each type must have to be usable (roles from rules.ts).
export const ESSENTIALS: Record<RoomType, string[]> = {
  bedroom: ['bed'],
  living: ['sofa'],
  kitchen: ['fridge', 'stove', 'kitchenSink'],
  bathroom: ['toilet', 'basin'],
  dining: ['diningTable', 'diningChair'],
  office: ['desk', 'officeChair'],
  hallway: [],
  other: [],
}

// Kept clear across a door, on each side of the wall, so it can be walked through.
export const DOOR_ZONE_M = 0.6
// Kept clear in front of a window by anything rising more than WINDOW_OVER_SILL_M
// above its sill (a sofa back just over the sill hides nothing that matters).
export const WINDOW_ZONE_M = 0.3
export const WINDOW_OVER_SILL_M = 0.1
// Higher than this off the floor, a piece doesn't block a floor zone (wall cabinets, mirrors).
const FLOOR_ZONE_TOP_M = 1.2

// Free floor a piece needs to be used, by role: in front (doors to open, a
// place to stand) or, for a bed, along one long side. Pieces that belong there
// (the chair at a desk) don't count against it.
export interface Clearance {
  side: 'front' | 'bedSide' | 'back'
  depth: number
  partners?: string[]
}
export const CLEARANCES: Record<string, Clearance> = {
  bed: { side: 'bedSide', depth: 0.5, partners: ['nightstand', 'tableLamp', 'rug'] },
  wardrobe: { side: 'front', depth: 0.7 },
  desk: { side: 'front', depth: 0.7, partners: ['officeChair', 'monitor', 'keyboard', 'deskLamp'] },
  sofa: { side: 'front', depth: 0.6, partners: ['coffeeTable', 'rug'] },
  armchair: { side: 'front', depth: 0.5, partners: ['coffeeTable', 'rug'] },
  diningChair: { side: 'back', depth: 0.4 },
  fridge: { side: 'front', depth: 0.7 },
  stove: { side: 'front', depth: 0.7 },
  kitchenSink: { side: 'front', depth: 0.6 },
  baseCabinet: { side: 'front', depth: 0.6 },
  washer: { side: 'front', depth: 0.7 },
  toilet: { side: 'front', depth: 0.6 },
  basin: { side: 'front', depth: 0.6 },
  bathtub: { side: 'front', depth: 0.6 },
  shower: { side: 'front', depth: 0.6 },
  bookcase: { side: 'front', depth: 0.5 },
  sideboard: { side: 'front', depth: 0.5 },
  console: { side: 'front', depth: 0.4 },
}

// Grid step for walking paths (metres).
const GRID_M = 0.1
// A spot in front of a door, this far out from the wall's face, starts a path.
const DOOR_STEP_M = 0.3

// One piece a recommender added: the item, the role it was suggested for and its room.
export interface PlacedPiece {
  itemId: string
  role: string
  roomId: string
}

export interface LayoutMetrics {
  // Rooms with essentials (typed rooms other than hallways / other).
  rooms: number
  roomsComplete: number
  essentialsWanted: number
  essentialsMet: number
  pieces: number
  // Conflicts on the level (in a wall, overlapping, outside the rooms).
  conflicts: number
  doors: number
  blockedDoors: number
  windows: number
  blockedWindows: number
  clearanceChecks: number
  clearanceMisses: number
  // Pieces whose access spot was in the home's main walkable area before they
  // were added (the connected floor touching the most door sides), and how
  // many of those are cut off from it after.
  accessChecks: number
  unreachable: number
  // Doors a walker could pass through before the pieces were added, and how
  // many of those it can't after.
  passableDoors: number
  doorsCut: number
  // Living rooms with a sofa and a TV (or TV stand), and how many face each other.
  facingPairs: number
  facingOk: number
  // Which piece broke which rule (a piece in a door's or window's zone, a
  // piece missing its clearance, a piece cut off), for a breakdown per role.
  problems: Problem[]
}

export interface Problem {
  itemId: string
  role: string
  kind: 'door' | 'window' | 'clearance' | 'unreachable'
}

const front = (angle: number): Point => ({ x: Math.sin(angle), y: Math.cos(angle) })
const right = (angle: number): Point => ({ x: Math.cos(angle), y: -Math.sin(angle) })

// A rectangle in an item's own frame: x across (right), z forward (front).
function localRect(item: Item, x0: number, x1: number, z0: number, z1: number): Polygon {
  const f = front(item.rotation.y)
  const r = right(item.rotation.y)
  const at = (x: number, z: number): Point => ({
    x: item.position.x + r.x * x + f.x * z,
    y: item.position.y + r.y * x + f.y * z,
  })
  return [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]
}

const halfSize = (item: Item) => ({
  hw: Math.abs(item.baseSize.x * item.scale.x) / 2,
  hd: Math.abs(item.baseSize.z * item.scale.z) / 2,
})

// The zones a piece needs clear; any one of them clear is enough (a bed's two sides).
export function clearanceZones(item: Item, c: Clearance): Polygon[] {
  const { hw, hd } = halfSize(item)
  if (c.side === 'front') return [localRect(item, -hw, hw, hd, hd + c.depth)]
  if (c.side === 'back') return [localRect(item, -hw, hw, -hd - c.depth, -hd)]
  // A bed's long sides, leaving the head end (nightstands) out.
  const from = Math.min(hd, -hd + 0.5)
  return [
    localRect(item, hw, hw + c.depth, from, hd),
    localRect(item, -hw - c.depth, -hw, from, hd),
  ]
}

// Where someone stands to use a piece (none for pieces nobody walks up to);
// reaching any one is enough. In front: the middle, or past either front
// corner (a sofa is sat on from the end of its coffee table's gap).
export function accessSpots(item: Item, role: string): Point[] {
  const c = CLEARANCES[role]
  if (!c) return []
  const { hw, hd } = halfSize(item)
  const out = BODY_RADIUS + 0.05
  const f = front(item.rotation.y)
  const r = right(item.rotation.y)
  const at = (x: number, z: number): Point => ({
    x: item.position.x + r.x * x + f.x * z,
    y: item.position.y + r.y * x + f.y * z,
  })
  if (c.side === 'front') return [at(0, hd + out), at(hw + out, hd + out), at(-hw - out, hd + out)]
  if (c.side === 'back')
    return [at(0, -hd - out), at(hw + out, -hd - out), at(-hw - out, -hd - out)]
  return [at(hw + out, 0), at(-hw - out, 0)]
}

// A rectangle across an opening: `depth` out from the wall's centre line on both
// sides, the opening's width along it. Null on a curved or zero-length wall.
export function openingZone(level: Level, openingId: string, depth: number): Polygon | null {
  const o = level.openings.find((x) => x.id === openingId)
  const wall = o && level.walls.find((w) => w.id === o.wallId)
  if (!o || !wall || wall.curvature || wallLength(wall) === 0) return null
  const c = pointAlongWall(wall, o.offset)
  const len = wallLength(wall)
  const d = { x: (wall.end.x - wall.start.x) / len, y: (wall.end.y - wall.start.y) / len }
  const n = { x: -d.y, y: d.x }
  const reach = wall.thickness / 2 + depth
  const at = (a: number, b: number): Point => ({
    x: c.x + d.x * a + n.x * b,
    y: c.y + d.y * a + n.y * b,
  })
  const w = o.width / 2
  return [at(-w, -reach), at(w, -reach), at(w, reach), at(-w, reach)]
}

// Walkable cells (a walker's centre fits there, inside a room) and their
// connected parts, on a fixed grid over the rooms.
export interface WalkGrid {
  x0: number
  y0: number
  nx: number
  ny: number
  // Part number per cell, -1 where a walker can't stand.
  part: Int32Array
}

export function walkGrid(level: Level, rooms: RoomFact[]): WalkGrid | null {
  const b = boundsOf(rooms.flatMap((r) => r.polygon))
  if (!b) return null
  const x0 = b.minX
  const y0 = b.minY
  const nx = Math.max(1, Math.ceil((b.maxX - b.minX) / GRID_M) + 1)
  const ny = Math.max(1, Math.ceil((b.maxY - b.minY) / GRID_M) + 1)
  const obstacles = walkObstacles(level).map((poly) => ({ poly, b: boundsOf(poly)! }))
  const part = new Int32Array(nx * ny).fill(-1)
  const free = new Uint8Array(nx * ny)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = { x: x0 + i * GRID_M, y: y0 + j * GRID_M }
      if (!rooms.some((r) => pointInPolygon(p, r.polygon))) continue
      const near = obstacles
        .filter(
          (o) =>
            p.x > o.b.minX - BODY_RADIUS &&
            p.x < o.b.maxX + BODY_RADIUS &&
            p.y > o.b.minY - BODY_RADIUS &&
            p.y < o.b.maxY + BODY_RADIUS,
        )
        .map((o) => o.poly)
      if (isFreeSpot(near, p)) free[j * nx + i] = 1
    }
  }
  // Flood fill, 4-neighbours.
  let next = 0
  const stack: number[] = []
  for (let start = 0; start < free.length; start++) {
    if (!free[start] || part[start] >= 0) continue
    part[start] = next
    stack.push(start)
    while (stack.length) {
      const k = stack.pop()!
      const i = k % nx
      const j = (k - i) / nx
      const around = [
        i > 0 ? k - 1 : -1,
        i < nx - 1 ? k + 1 : -1,
        j > 0 ? k - nx : -1,
        j < ny - 1 ? k + nx : -1,
      ]
      for (const m of around) {
        if (m >= 0 && free[m] && part[m] < 0) {
          part[m] = next
          stack.push(m)
        }
      }
    }
    next++
  }
  return { x0, y0, nx, ny, part }
}

// The parts of the walkable cells within `reach` of a point.
function partsNear(grid: WalkGrid, p: Point, reach = 0.15): Set<number> {
  const out = new Set<number>()
  const steps = Math.ceil(reach / GRID_M)
  const ci = Math.round((p.x - grid.x0) / GRID_M)
  const cj = Math.round((p.y - grid.y0) / GRID_M)
  for (let j = cj - steps; j <= cj + steps; j++) {
    for (let i = ci - steps; i <= ci + steps; i++) {
      if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) continue
      const part = grid.part[j * grid.nx + i]
      if (part >= 0) out.add(part)
    }
  }
  return out
}

// The spots just off each door on both sides of its wall.
function doorSpots(level: Level): { id: string; spots: Point[] }[] {
  return level.openings.flatMap((o) => {
    if (o.type !== 'door') return []
    const wall = level.walls.find((w) => w.id === o.wallId)
    if (!wall || wall.curvature || wallLength(wall) === 0) return []
    const c = pointAlongWall(wall, o.offset)
    const len = wallLength(wall)
    const n = { x: -(wall.end.y - wall.start.y) / len, y: (wall.end.x - wall.start.x) / len }
    const k = wall.thickness / 2 + DOOR_STEP_M
    return [
      {
        id: o.id,
        spots: [
          { x: c.x + n.x * k, y: c.y + n.y * k },
          { x: c.x - n.x * k, y: c.y - n.y * k },
        ],
      },
    ]
  })
}

// The parts next to each side of each door.
const doorSides = (grid: WalkGrid, doors: { spots: Point[] }[]): Set<number>[][] =>
  doors.map((d) => d.spots.map((s) => partsNear(grid, s)))

// The part touching the most door sides (ties: the lower number), or -1.
function mainPart(sides: Set<number>[][]): number {
  const count = new Map<number, number>()
  for (const door of sides)
    for (const side of door) for (const p of side) count.set(p, (count.get(p) ?? 0) + 1)
  let best = -1
  for (const [p, n] of count) {
    const bestN = count.get(best) ?? 0
    if (n > bestN || (n === bestN && p < best)) best = p
  }
  return best
}

const meets = (a: Set<number>, b: Set<number>) => [...a].some((p) => b.has(p))

// Measure the pieces added to `after` (the same level as `before`, plus them).
export function layoutMetrics(
  before: Level,
  after: Level,
  rooms: RoomFact[],
  pieces: PlacedPiece[],
): LayoutMetrics {
  const items = new Map(after.items.map((i) => [i.id, i]))
  const placed = pieces.flatMap((p) => {
    const item = items.get(p.itemId)
    return item ? [{ ...p, item, solid: itemSolid(item) }] : []
  })
  const blocksFloor = (s: ReturnType<typeof itemSolid>) =>
    s.top - s.bottom >= FLAT_HEIGHT && s.bottom < FLOOR_ZONE_TOP_M

  // Coverage of essentials.
  let roomsWithNeeds = 0
  let roomsComplete = 0
  let essentialsWanted = 0
  let essentialsMet = 0
  for (const room of rooms) {
    const needs = ESSENTIALS[room.type]
    if (!needs.length) continue
    roomsWithNeeds++
    const roles = new Set(placed.filter((p) => p.roomId === room.id).map((p) => p.role))
    const met = needs.filter((r) => roles.has(r)).length
    essentialsWanted += needs.length
    essentialsMet += met
    if (met === needs.length) roomsComplete++
  }

  // With the rooms as they are after (which items stand in which room).
  const conflicts = levelConflicts(after, levelRooms(after)).filter((c) =>
    ['itemInWall', 'itemsOverlap', 'itemOutsideRooms'].includes(c.kind),
  ).length

  // Doors and windows kept clear.
  const problems: Problem[] = []
  const report = (p: PlacedPiece, kind: Problem['kind']) =>
    problems.push({ itemId: p.itemId, role: p.role, kind })
  let doors = 0
  let blockedDoors = 0
  let windows = 0
  let blockedWindows = 0
  for (const o of after.openings) {
    const isDoor = o.type === 'door'
    const zone = openingZone(after, o.id, isDoor ? DOOR_ZONE_M : WINDOW_ZONE_M)
    if (!zone) continue
    const sill = o.sillHeight ?? 0
    const inZone = placed.filter(
      (p) =>
        (isDoor
          ? blocksFloor(p.solid)
          : p.solid.top - p.solid.bottom >= FLAT_HEIGHT &&
            p.solid.top > sill + WINDOW_OVER_SILL_M) &&
        convexOverlap(zone, p.solid.footprint, 1e-3),
    )
    for (const p of inZone) report(p, isDoor ? 'door' : 'window')
    if (isDoor) {
      doors++
      if (inZone.length) blockedDoors++
    } else {
      windows++
      if (inZone.length) blockedWindows++
    }
  }

  // Clearances: walls (as a walker meets them) and every other solid piece.
  const structure = walkObstacles({ ...after, items: [] })
  const solids = after.items.map((i) => ({ id: i.id, solid: itemSolid(i) }))
  const roleOf = new Map(placed.map((p) => [p.itemId, p.role]))
  let clearanceChecks = 0
  let clearanceMisses = 0
  for (const p of placed) {
    const c = CLEARANCES[p.role]
    if (!c) continue
    clearanceChecks++
    const partners = new Set(c.partners ?? [])
    const clear = (zone: Polygon) =>
      !structure.some((s) => convexOverlap(zone, s, 1e-3)) &&
      !solids.some(
        (o) =>
          o.id !== p.itemId &&
          blocksFloor(o.solid) &&
          !partners.has(roleOf.get(o.id) ?? '') &&
          convexOverlap(zone, o.solid.footprint, 1e-3),
      )
    if (!clearanceZones(p.item, c).some(clear)) {
      clearanceMisses++
      report(p, 'clearance')
    }
  }

  // Walking paths: through every door, and from the main floor to each piece.
  let accessChecks = 0
  let unreachable = 0
  let passableDoors = 0
  let doorsCut = 0
  const gridBefore = walkGrid(before, rooms)
  const gridAfter = walkGrid(after, rooms)
  if (gridBefore && gridAfter) {
    const spots = doorSpots(after)
    const was = doorSides(gridBefore, spots)
    const now = doorSides(gridAfter, spots)
    for (let d = 0; d < spots.length; d++) {
      if (!meets(was[d][0], was[d][1])) continue
      passableDoors++
      if (!meets(now[d][0], now[d][1])) doorsCut++
    }
    const mainBefore = mainPart(was)
    const mainAfter = mainPart(now)
    const reachable = (grid: WalkGrid, main: number, at: Point[]) =>
      main >= 0 && at.some((s) => partsNear(grid, s).has(main))
    for (const p of placed) {
      const at = accessSpots(p.item, p.role)
      if (!at.length || p.solid.bottom >= FLAT_HEIGHT) continue
      if (!reachable(gridBefore, mainBefore, at)) continue
      accessChecks++
      if (!reachable(gridAfter, mainAfter, at)) {
        unreachable++
        report(p, 'unreachable')
      }
    }
  }

  // Facing: the sofa and the TV of a living room look at each other (within 30°).
  let facingPairs = 0
  let facingOk = 0
  for (const room of rooms) {
    const here = placed.filter((p) => p.roomId === room.id)
    const sofa = here.find((p) => p.role === 'sofa')
    const tv = here.find((p) => p.role === 'tv') ?? here.find((p) => p.role === 'tvStand')
    if (!sofa || !tv) continue
    facingPairs++
    const looksAt = (from: Item, to: Item) => {
      const d = { x: to.position.x - from.position.x, y: to.position.y - from.position.y }
      const len = Math.hypot(d.x, d.y)
      if (len === 0) return false
      const f = front(from.rotation.y)
      return (f.x * d.x + f.y * d.y) / len >= Math.cos(Math.PI / 6)
    }
    if (looksAt(sofa.item, tv.item) && looksAt(tv.item, sofa.item)) facingOk++
  }

  return {
    rooms: roomsWithNeeds,
    roomsComplete,
    essentialsWanted,
    essentialsMet,
    pieces: placed.length,
    conflicts,
    doors,
    blockedDoors,
    windows,
    blockedWindows,
    clearanceChecks,
    clearanceMisses,
    accessChecks,
    unreachable,
    passableDoors,
    doorsCut,
    facingPairs,
    facingOk,
    problems,
  }
}
