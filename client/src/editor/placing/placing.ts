// Where new things go, in plan metres, for both views of the editor (the 2D
// plan and the 3D scene add furniture the same way): default spots, the free
// spot nearest a point (one the document's rules accept: not in a wall, not
// overlapping furniture), and the new items and lights themselves. Pure: no
// React, no rendering.
import {
  applyHomeCommand,
  levelRooms,
  pointInPolygon,
  type EditingArea,
  type HomeCommand,
  type HomeV1,
  type Item,
  type Level,
  type Light,
  type Placement,
  type Point,
  type RoomFact,
  type Size3,
  type Vec3,
} from '@xplor/home'
import { newId } from '../plan2d/plan2d'

// A new light hangs this high (metres above the floor).
export const NEW_LIGHT_ELEVATION_M = 1.2
export const NEW_LIGHT_COLOR = '#fff2cc'
export const NEW_LIGHT_INTENSITY = 3
// Free spots are looked for in rings this far apart, this many rings out.
const RING_STEP_M = 0.25
const RINGS = 16
// Default spots sit this far apart, and this far in from the area's edge.
const SPOT_STEP_M = 0.8
const EDGE_M = 0.5

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (n: number) => Math.round(n * 1e6) / 1e6

// The n-th spot on a 4-wide grid near the middle of the area (so repeated
// adds don't stack), kept 0.5 m in from its edges.
export function defaultSpot(n: number, area: EditingArea): Point {
  const { centre, width, length } = area
  return {
    x: clamp(
      centre.x + (n % 4) * SPOT_STEP_M - 1.2,
      centre.x - width / 2 + EDGE_M,
      centre.x + width / 2 - EDGE_M,
    ),
    y: clamp(
      centre.y + Math.floor(n / 4) * SPOT_STEP_M - 1.2,
      centre.y - length / 2 + EDGE_M,
      centre.y + length / 2 - EDGE_M,
    ),
  }
}

// A point kept inside the area.
export function clampToArea(p: Point, area: EditingArea): Point {
  const { centre, width, length } = area
  return {
    x: clamp(p.x, centre.x - width / 2, centre.x + width / 2),
    y: clamp(p.y, centre.y - length / 2, centre.y + length / 2),
  }
}

// The free spot nearest `at` where the document accepts `place(spot)` (not in
// a wall, not overlapping furniture) and `accept(spot)` holds: `at` itself,
// else rings around it 0.25 m apart, out to 4 m. Null when there's no free
// spot that close.
export function freeSpotNear(
  doc: HomeV1,
  at: Point,
  place: (spot: Point) => HomeCommand,
  accept: (spot: Point) => boolean = () => true,
): HomeCommand | null {
  const fits = (spot: Point) => {
    if (!accept(spot)) return null
    const command = place(spot)
    return applyHomeCommand(doc, command).ok ? command : null
  }
  const here = fits(at)
  if (here) return here
  for (let ring = 1; ring <= RINGS; ring++) {
    const r = ring * RING_STEP_M
    const steps = 8 * ring
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps
      const found = fits({ x: round(at.x + r * Math.cos(a)), y: round(at.y + r * Math.sin(a)) })
      if (found) return found
    }
  }
  return null
}

const inRoom = (p: Point, rooms: RoomFact[]) => rooms.some((r) => pointInPolygon(p, r.polygon))

// The middle of a room (the average of its corners).
const middleOf = (room: RoomFact): Point => ({
  x: room.polygon.reduce((sum, p) => sum + p.x, 0) / room.polygon.length,
  y: room.polygon.reduce((sum, p) => sum + p.y, 0) / room.polygon.length,
})

// Where to start looking for a spot for new furniture asked for at `at`: `at`
// itself when it lies in a room (or the plan has no rooms yet), else the
// middle of the room nearest to it. (The middle of the view, say, can be empty
// board far from the house.)
export function towardRooms(at: Point, rooms: RoomFact[]): Point {
  if (rooms.length === 0 || inRoom(at, rooms)) return at
  let best = middleOf(rooms[0])
  for (const room of rooms.slice(1)) {
    const m = middleOf(room)
    if (Math.hypot(m.x - at.x, m.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y)) best = m
  }
  return best
}

// The command that adds `make(spot)` to the level at the free spot nearest
// `at` (kept inside the editing area), or null when there's no room for it.
// When the plan has rooms, new furniture lands inside one (the rules flag a
// piece outside every room but don't refuse it): the search starts in the
// nearest room and only accepts spots in a room.
export function addItemNear(
  doc: HomeV1,
  level: Level,
  area: EditingArea,
  at: Point,
  make: (spot: Point) => Item,
): Extract<HomeCommand, { type: 'addItems' }> | null {
  const rooms = levelRooms(level)
  const start = towardRooms(clampToArea(at, area), rooms)
  const command = freeSpotNear(
    doc,
    start,
    (spot) => ({ type: 'addItems', levelId: level.id, items: [make(spot)] }),
    (spot) => rooms.length === 0 || inRoom(spot, rooms),
  )
  return command?.type === 'addItems' ? command : null
}

export interface NewModel {
  source: string
  name: string
  catalogId?: string
  baseSize: Size3
}

const ONE: Size3 = { x: 1, y: 1, z: 1 }
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

export function modelItem(model: NewModel, at: Placement, rotationY = 0): Item {
  return {
    id: newId('item'),
    name: model.name,
    kind: 'model',
    source: model.source,
    ...(model.catalogId ? { catalogId: model.catalogId } : {}),
    baseSize: model.baseSize,
    position: at,
    rotation: { ...ZERO, y: rotationY },
    scale: ONE,
  }
}

// A 1 m cube or 1 m-across sphere standing at `at`.
export function primitiveItem(shape: 'cube' | 'sphere', at: Point): Item {
  return {
    id: newId('item'),
    name: shape === 'cube' ? 'Cube' : 'Sphere',
    kind: 'primitive',
    source: shape,
    baseSize: ONE,
    position: { ...at, elevation: 0 },
    rotation: ZERO,
    scale: ONE,
  }
}

export function newLight(at: Point): Light {
  return {
    id: newId('light'),
    type: 'point',
    position: { ...at, elevation: NEW_LIGHT_ELEVATION_M },
    color: NEW_LIGHT_COLOR,
    intensity: NEW_LIGHT_INTENSITY,
  }
}
