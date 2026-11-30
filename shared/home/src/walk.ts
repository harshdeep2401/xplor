// Walking through a level at eye height (P3): what blocks a walker, moving
// with collide-and-slide, where a walk starts and which room the walker is
// in. A walker is a circle on the plan (BODY_RADIUS) from the floor up to
// BODY_HEIGHT. Pure: the 3D view's walk mode calls it every frame.
import { editingArea, levelRooms, type RoomFact } from './describe'
import { doorLeafSolid } from './doors'
import { boundsOf, pointInPolygon, signedArea, type Polygon } from './geometry'
import { FLAT_HEIGHT, itemSolid, wallHeightOf, wallSolids, type Solid } from './solids'
import type { Level, Point } from './types'

// The user's answers (docs/plans/continue-p3.md): eye 1.6 m, 1.4 m/s, 2.8 m/s
// with Shift, a body 0.25 m in radius (fits a 0.7 m door).
export const EYE_HEIGHT = 1.6
export const WALK_SPEED = 1.4
export const RUN_SPEED = 2.8
export const BODY_RADIUS = 0.25
// Top of the head: anything wholly above it (a door's head, a shelf up high)
// doesn't block.
export const BODY_HEIGHT = 1.8

// Where the walker stands and which way it looks: heading in radians on the
// plan, 0 = +x, π/2 = +y.
export interface WalkerPose {
  position: Point
  heading: number
}

type WalkLevel = Pick<Level, 'walls' | 'openings' | 'items' | 'wallHeight'>

const inBodyRange = (s: Solid): boolean => s.bottom < BODY_HEIGHT && s.top > 0

const counterClockwise = (poly: Polygon): Polygon =>
  signedArea(poly) < 0 ? [...poly].reverse() : poly

// Everything that blocks a walker, as convex footprints on the plan: wall
// pieces (door gaps open, a window's wall below its sill closed), open door
// leaves, and items that aren't flat (rugs don't block). Curved walls block
// whole: the 3D view doesn't cut their openings.
export function walkObstacles(level: WalkLevel): Polygon[] {
  const solids: Solid[] = []
  for (const wall of level.walls) {
    const openings = wall.curvature ? [] : level.openings
    solids.push(...wallSolids(wall, openings, wallHeightOf(wall, level)))
    for (const o of openings) {
      const leaf = doorLeafSolid(wall, o)
      if (leaf) solids.push(leaf)
    }
  }
  for (const item of level.items) {
    const solid = itemSolid(item)
    if (solid.top - solid.bottom >= FLAT_HEIGHT) solids.push(solid)
  }
  return solids
    .filter((s) => inBodyRange(s) && s.footprint.length >= 3)
    .map((s) => counterClockwise(s.footprint))
}

// How far to move a circle at `p` (radius r) to clear a convex polygon
// (counter-clockwise), or null when it is clear already.
function pushOut(p: Point, poly: Polygon, r: number): Point | null {
  let inside = true
  let nearestEdge = { d: -Infinity, nx: 0, ny: 0 }
  let closest = { dist: Infinity, x: 0, y: 0 }
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const len = Math.hypot(ex, ey)
    if (len === 0) continue
    // Outward normal of a counter-clockwise edge; d > 0 outside its line.
    const nx = ey / len
    const ny = -ex / len
    const d = (p.x - a.x) * nx + (p.y - a.y) * ny
    if (d > 0) inside = false
    if (d > nearestEdge.d) nearestEdge = { d, nx, ny }
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (len * len)))
    const cx = a.x + t * ex
    const cy = a.y + t * ey
    const dist = Math.hypot(p.x - cx, p.y - cy)
    if (dist < closest.dist) closest = { dist, x: cx, y: cy }
  }
  if (inside) {
    const k = r - nearestEdge.d
    return { x: nearestEdge.nx * k, y: nearestEdge.ny * k }
  }
  if (closest.dist >= r) return null
  const k = (r - closest.dist) / closest.dist
  return { x: (p.x - closest.x) * k, y: (p.y - closest.y) * k }
}

const RESOLVE_PASSES = 4

// Push a circle out of every obstacle it overlaps (a few passes, for corners).
function resolve(obstacles: Polygon[], p: Point, radius: number): Point {
  let at = p
  for (let pass = 0; pass < RESOLVE_PASSES; pass++) {
    let moved = false
    for (const poly of obstacles) {
      const push = pushOut(at, poly, radius)
      if (!push) continue
      at = { x: at.x + push.x, y: at.y + push.y }
      moved = true
    }
    if (!moved) break
  }
  return at
}

// Does a circle at `p` touch no obstacle? (Touching within 1 mm is fine.)
export function isFreeSpot(obstacles: Polygon[], p: Point, radius = BODY_RADIUS): boolean {
  return obstacles.every((poly) => pushOut(p, poly, radius - 1e-3) === null)
}

// Move a walker by `delta` (metres on the plan): it stops at whatever blocks it
// and slides along it. Moved in sub-steps no longer than half the radius, so a
// long step (a slow frame) can't jump through a thin wall.
export function moveWalker(
  obstacles: Polygon[],
  from: Point,
  delta: Point,
  radius = BODY_RADIUS,
): Point {
  const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.y) / (radius / 2)))
  let at = from
  for (let i = 0; i < steps; i++) {
    at = resolve(obstacles, { x: at.x + delta.x / steps, y: at.y + delta.y / steps }, radius)
  }
  return at
}

// The smallest room the point is in, or null outside every room.
export function roomAt(rooms: RoomFact[], p: Point): RoomFact | null {
  let best: RoomFact | null = null
  for (const room of rooms) {
    if (pointInPolygon(p, room.polygon) && (!best || room.area < best.area)) best = room
  }
  return best
}

const SEARCH_STEP = 0.1
const SEARCH_RADIUS = 5

// The free spot nearest `at` (rings 10 cm apart) that `accept` allows, or null.
function freeSpotNear(
  obstacles: Polygon[],
  at: Point,
  accept: (p: Point) => boolean,
): Point | null {
  for (let ring = 0; ring * SEARCH_STEP <= SEARCH_RADIUS; ring++) {
    const r = ring * SEARCH_STEP
    const count = Math.max(1, ring * 8)
    for (let k = 0; k < count; k++) {
      const angle = (2 * Math.PI * k) / count
      const p = { x: at.x + r * Math.cos(angle), y: at.y + r * Math.sin(angle) }
      if (accept(p) && isFreeSpot(obstacles, p)) return p
    }
  }
  return null
}

// Area-weighted centre of a polygon with an area (rooms always have one).
function centroid(poly: Polygon): Point {
  const a = signedArea(poly)
  let x = 0
  let y = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const cross = p.x * q.y - q.x * p.y
    x += (p.x + q.x) * cross
    y += (p.y + q.y) * cross
  }
  return { x: x / (6 * a), y: y / (6 * a) }
}

// How far inside a door the walk starts: clear of the wall and its casing.
const DOOR_STEP_IN = 0.15

// Just inside the first door (document order) in an exterior wall (a room on
// one side only), facing into the home.
function startAtFrontDoor(level: Level, rooms: RoomFact[], obstacles: Polygon[]) {
  const walls = new Map(level.walls.map((w) => [w.id, w]))
  for (const o of level.openings) {
    const wall = walls.get(o.wallId)
    if (o.type !== 'door' || !wall || wall.curvature) continue
    const dx = wall.end.x - wall.start.x
    const dy = wall.end.y - wall.start.y
    const length = Math.hypot(dx, dy)
    if (length === 0) continue
    const centre = {
      x: wall.start.x + dx * o.offset,
      y: wall.start.y + dy * o.offset,
    }
    // The wall's left normal, and the point a step in on either side.
    const n = { x: -dy / length, y: dx / length }
    const s = wall.thickness / 2 + BODY_RADIUS + DOOR_STEP_IN
    const left = roomAt(rooms, { x: centre.x + n.x * s, y: centre.y + n.y * s })
    const right = roomAt(rooms, { x: centre.x - n.x * s, y: centre.y - n.y * s })
    if (!left === !right) continue
    const side = left ? 1 : -1
    const room = (left ?? right)!
    const inward = { x: n.x * side, y: n.y * side }
    const spot = freeSpotNear(
      obstacles,
      { x: centre.x + inward.x * s, y: centre.y + inward.y * s },
      (p) => roomAt(rooms, p) === room,
    )
    if (spot) return { position: spot, heading: Math.atan2(inward.y, inward.x) }
  }
  return null
}

// Where walk mode starts: just inside a door on an exterior wall facing in;
// else at a free spot near the largest room's centre, looking along its longer
// side; else near the middle of the editing area.
export function walkStart(level: Level, rooms: RoomFact[] = levelRooms(level)): WalkerPose {
  const obstacles = walkObstacles(level)
  const atDoor = startAtFrontDoor(level, rooms, obstacles)
  if (atDoor) return atDoor

  const largest = [...rooms].sort((a, b) => b.area - a.area)[0]
  if (largest) {
    const b = boundsOf(largest.polygon)!
    const heading = b.maxX - b.minX >= b.maxY - b.minY ? 0 : Math.PI / 2
    const inRoom = (p: Point) => pointInPolygon(p, largest.polygon)
    const spot = freeSpotNear(obstacles, centroid(largest.polygon), inRoom)
    if (spot) return { position: spot, heading }
  }

  const { centre } = editingArea(level)
  return { position: freeSpotNear(obstacles, centre, () => true) ?? centre, heading: 0 }
}
