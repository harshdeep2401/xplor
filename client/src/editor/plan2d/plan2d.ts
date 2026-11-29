// The 2D plan editor's pure logic, in METRES on the home document (F9,
// docs/plans/f9-home-document-design.md): snapping, what each drawing tool
// creates, box selection and duplication. No React, no Konva. The stage draws
// metres × px-per-metre (`ppm`, the document's `trace` scale), and tools turn
// the pointer back into metres before calling these.
import {
  locateOnWall,
  pointAlongWall,
  wallLength,
  type HomeCommand,
  type Label,
  type Level,
  type ObjectKind,
  type Opening,
  type Point,
  type Wall,
} from '@xplor/home'

// The board's scale when a document has no `trace` (the legacy default).
export const LEGACY_PIXELS_PER_METRE = 40

// Sizes of new things, in metres.
export const NEW_WALL_THICKNESS_M = 0.2
export const NEW_DOOR_WIDTH_M = 0.9
export const DOOR_HEIGHT_M = 2.1
export const WINDOW_HEIGHT_M = 1.2
export const WINDOW_SILL_M = 0.9
export const MIN_WINDOW_WIDTH_M = 0.3
export const NEW_LABEL_FONT_M = 0.5

// How close (board pixels) the pointer must be to snap.
export const SNAP_DISTANCE_PX = 20

// A wall is straightened when it's within ~11° of horizontal or vertical.
const STRAIGHTEN_RATIO = 0.2

export const formatMetres = (metres: number, decimals = 2) => `${metres.toFixed(decimals)} m`

// Ids are opaque and random: two things made in one event must never clash.
export const newId = (kind: ObjectKind) => `${kind}_${crypto.randomUUID()}`

// --- snapping ------------------------------------------------------------------

// The nearest wall end or middle within `threshold` metres, else `p` itself.
// Used for wall ends and the measuring tools.
export function snapToWallPoints(p: Point, walls: Wall[], threshold: number): Point {
  let best = p
  let bestDistance = threshold
  for (const w of walls) {
    for (const c of [w.start, w.end, pointAlongWall(w, 0.5)]) {
      const d = Math.hypot(c.x - p.x, c.y - p.y)
      if (d < bestDistance) {
        bestDistance = d
        best = c
      }
    }
  }
  return best
}

export interface WallSnap {
  wall: Wall
  // Where along the wall (0..1 by length), the point there, and the wall's
  // direction at that point in degrees (for drawing a door or window turned with it).
  offset: number
  point: Point
  angle: number
}

// The wall direction (degrees) at `offset` along it; curved walls turn.
export function wallAngleAt(wall: Wall, offset: number): number {
  const a = pointAlongWall(wall, Math.max(0, offset - 0.01))
  const b = pointAlongWall(wall, Math.min(1, offset + 0.01))
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
}

// The nearest wall within `threshold` metres of `p`, and where on it.
export function snapToWall(p: Point, walls: Wall[], threshold: number): WallSnap | null {
  let best: WallSnap | null = null
  let bestDistance = threshold
  for (const wall of walls) {
    const { offset, distance } = locateOnWall(wall, p)
    if (distance < bestDistance) {
      bestDistance = distance
      best = { wall, offset, point: pointAlongWall(wall, offset), angle: wallAngleAt(wall, offset) }
    }
  }
  return best
}

// An opening of `width` metres centred at `offset` along a wall, pulled in so
// it fits on the wall. Null when the wall is shorter than the opening.
export function fitOnWall(wall: Wall, offset: number, width: number): number | null {
  const length = wallLength(wall)
  if (width > length) return null
  const half = width / 2 / length
  return Math.min(1 - half, Math.max(half, offset))
}

// --- drawing tools -------------------------------------------------------------

// A zero-length wall at `p` (snapped to the walls there); its end then follows
// the pointer (wallEnd). The document accepts it once it has a length.
export function startWall(p: Point, walls: Wall[], threshold: number): Wall {
  const at = snapToWallPoints(p, walls, threshold)
  return { id: newId('wall'), start: at, end: at, thickness: NEW_WALL_THICKNESS_M }
}

// Where a wall drawn from `start` ends for the pointer at `p`: straightened
// when nearly horizontal or vertical (always with Shift), then snapped to the
// other walls' ends and middles.
export function wallEnd(
  start: Point,
  p: Point,
  walls: Wall[],
  straight: boolean,
  threshold: number,
): Point {
  let { x, y } = p
  const dx = Math.abs(x - start.x)
  const dy = Math.abs(y - start.y)
  if (straight || dx < dy * STRAIGHTEN_RATIO || dy < dx * STRAIGHTEN_RATIO) {
    if (dx < dy) x = start.x
    else y = start.y
  }
  return snapToWallPoints({ x, y }, walls, threshold)
}

// A door placed with one click on the nearest wall; null when no wall is near
// (doors and windows always sit in a wall).
export function placeDoor(p: Point, walls: Wall[], threshold: number): Opening | null {
  const snap = snapToWall(p, walls, threshold)
  if (!snap) return null
  const width = Math.min(NEW_DOOR_WIDTH_M, wallLength(snap.wall))
  return {
    id: newId('opening'),
    type: 'door',
    wallId: snap.wall.id,
    offset: fitOnWall(snap.wall, snap.offset, width) ?? 0.5,
    width,
    height: DOOR_HEIGHT_M,
  }
}

// A window dragged along a wall, from where the drag started on it to the
// pointer: as wide as the drag (at least MIN_WINDOW_WIDTH_M), on that wall.
export function windowAlong(start: WallSnap, p: Point, id: string): Opening | null {
  const wall = start.wall
  const length = wallLength(wall)
  const end = locateOnWall(wall, p).offset
  const width = Math.min(
    length,
    Math.max(MIN_WINDOW_WIDTH_M, Math.abs(end - start.offset) * length),
  )
  const offset = fitOnWall(wall, (start.offset + end) / 2, width)
  if (offset === null) return null
  return {
    id,
    type: 'window',
    wallId: wall.id,
    offset,
    width,
    height: WINDOW_HEIGHT_M,
    sillHeight: WINDOW_SILL_M,
  }
}

// A room name at `p`, renamed in the properties panel.
export const placeLabel = (p: Point): Label => ({
  id: newId('label'),
  position: p,
  text: 'Room Name',
  fontSize: NEW_LABEL_FONT_M,
})

// --- selection -----------------------------------------------------------------

export function kindOf(level: Level, id: string): ObjectKind | null {
  if (level.walls.some((o) => o.id === id)) return 'wall'
  if (level.openings.some((o) => o.id === id)) return 'opening'
  if (level.labels.some((o) => o.id === id)) return 'label'
  if (level.items.some((o) => o.id === id)) return 'item'
  if (level.lights.some((o) => o.id === id)) return 'light'
  return null
}

export function allIds(level: Level): string[] {
  return [level.walls, level.openings, level.labels, level.items, level.lights].flatMap((list) =>
    list.map((o) => o.id),
  )
}

// Where an opening is drawn: its centre on its wall and the wall's direction there.
export function openingPlacement(level: Level, opening: Opening) {
  const wall = level.walls.find((w) => w.id === opening.wallId)
  if (!wall) return null
  return {
    wall,
    point: pointAlongWall(wall, opening.offset),
    angle: wallAngleAt(wall, opening.offset),
  }
}

export interface Box {
  start: Point
  end: Point
}

// Ids of what a selection box (metres) covers: a wall when either end is
// inside, an opening when its centre is, anything else when its position is.
export function objectsInBox(level: Level, box: Box): string[] {
  const minX = Math.min(box.start.x, box.end.x)
  const maxX = Math.max(box.start.x, box.end.x)
  const minY = Math.min(box.start.y, box.end.y)
  const maxY = Math.max(box.start.y, box.end.y)
  const inside = (p: Point) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
  return [
    ...level.walls.filter((w) => inside(w.start) || inside(w.end)),
    ...level.openings.filter((o) => {
      const at = openingPlacement(level, o)
      return at !== null && inside(at.point)
    }),
    ...level.labels.filter((t) => inside(t.position)),
    ...level.items.filter((i) => inside(i.position)),
    ...level.lights.filter((g) => inside(g.position)),
  ].map((o) => o.id)
}

// What a move of the selection moves: openings ride on their walls, so they
// are left out (a lone selected opening slides along its wall instead).
export const movableIds = (level: Level, ids: string[]) =>
  ids.filter((id) => kindOf(level, id) !== 'opening')

// Copies of the objects `ids`, `offset` metres away (both ways), with fresh ids,
// as one command. An opening is copied only with its wall (onto the copy).
// Null when there's nothing to copy.
export function duplicateCommand(
  level: Level,
  ids: string[],
  offset: number,
  makeId: (kind: ObjectKind) => string = newId,
): { command: HomeCommand; ids: string[] } | null {
  const want = new Set(ids)
  const by = <P extends Point>(p: P): P => ({ ...p, x: p.x + offset, y: p.y + offset })
  const wallCopy = new Map<string, string>()
  const walls = level.walls
    .filter((w) => want.has(w.id))
    .map((w) => {
      const id = makeId('wall')
      wallCopy.set(w.id, id)
      return { ...w, id, start: by(w.start), end: by(w.end) }
    })
  const openings = level.openings
    .filter((o) => wallCopy.has(o.wallId))
    .map((o) => ({ ...o, id: makeId('opening'), wallId: wallCopy.get(o.wallId)! }))
  const labels = level.labels
    .filter((t) => want.has(t.id))
    .map((t) => ({ ...t, id: makeId('label'), position: by(t.position) }))
  const items = level.items
    .filter((i) => want.has(i.id))
    .map((i) => ({ ...i, id: makeId('item'), position: by(i.position) }))
  const lights = level.lights
    .filter((g) => want.has(g.id))
    .map((g) => ({
      ...g,
      id: makeId('light'),
      position: by(g.position),
      ...(g.target ? { target: by(g.target) } : {}),
    }))

  const levelId = level.id
  const commands: HomeCommand[] = []
  if (walls.length) commands.push({ type: 'addWalls', levelId, walls })
  if (openings.length) commands.push({ type: 'addOpenings', levelId, openings })
  if (labels.length) commands.push({ type: 'addLabels', levelId, labels })
  if (items.length) commands.push({ type: 'addItems', levelId, items })
  if (lights.length) commands.push({ type: 'addLights', levelId, lights })
  if (commands.length === 0) return null
  const copied = [walls, openings, labels, items, lights].flatMap((l) => l.map((o) => o.id))
  return { command: { type: 'batch', commands }, ids: copied }
}
