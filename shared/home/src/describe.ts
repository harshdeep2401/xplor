// Everything derived from a home: never stored, always recomputed, so it can't
// go stale. Rooms (with names and types), which room each item stands in, the
// editing area, and conflicts (things in each other's way). Pure.
import {
  boundsOf,
  convexOverlap,
  pointInPolygon,
  wallLength,
  wallPath,
  type Polygon,
} from './geometry'
import { describeRoom, detectRooms } from './rooms'
import {
  TOUCH_TOLERANCE,
  isSolidItem,
  itemSolid,
  wallHeightOf,
  wallSolids,
  type Solid,
} from './solids'
import type { HomeV1, Level, RoomType } from './types'

export interface RoomFact {
  id: string
  name?: string
  type: RoomType
  polygon: Polygon
  area: number // m²
  itemIds: string[]
}

// The area items must stay in (plan metres), and the height they must fit under.
export interface EditingArea {
  centre: { x: number; y: number }
  width: number // along plan x
  length: number // along plan y
  height: number
}

export type Conflict =
  | { kind: 'itemInWall'; itemId: string; wallId: string }
  | { kind: 'itemsOverlap'; itemIds: [string, string] }
  | { kind: 'itemOutsideRooms'; itemId: string }
  | { kind: 'openingDoesNotFit'; openingId: string; wallId: string }
  | { kind: 'openingWithoutWall'; openingId: string; wallId: string }

export interface LevelFacts {
  levelId: string
  area: EditingArea
  rooms: RoomFact[]
  // The room each item stands in (by its position), or null outside every room.
  itemRoom: Record<string, string | null>
  conflicts: Conflict[]
}

export interface HomeFacts {
  levels: LevelFacts[]
}

export const DEFAULT_AREA_M = 10
// Margin around a plan, and the smallest area, as the 3D grid uses today.
const AREA_MARGIN_M = 2
const MIN_AREA_M = 4
export const fitArea = (extent: number): number =>
  Math.max(MIN_AREA_M, Math.ceil(extent + AREA_MARGIN_M))

export function editingArea(level: Level): EditingArea {
  const points = level.walls.flatMap((w) => wallPath(w))
  const b = boundsOf(points)
  const height = Math.max(level.wallHeight, ...level.walls.map((w) => wallHeightOf(w, level)))
  if (!b) {
    return {
      centre: { x: 0, y: 0 },
      width: level.area?.width ?? DEFAULT_AREA_M,
      length: level.area?.length ?? DEFAULT_AREA_M,
      height,
    }
  }
  return {
    centre: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 },
    width: fitArea(b.maxX - b.minX),
    length: fitArea(b.maxY - b.minY),
    height,
  }
}

export function levelRooms(level: Level): RoomFact[] {
  return detectRooms(level.walls).map((r, i) => ({
    id: `room-${i + 1}`,
    ...describeRoom(r.polygon, r.area, level.labels),
    polygon: r.polygon,
    area: r.area,
    itemIds: level.items
      .filter((item) => pointInPolygon(item.position, r.polygon))
      .map((item) => item.id),
  }))
}

const overlaps = (a: Solid, b: Solid): boolean =>
  Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > TOUCH_TOLERANCE &&
  convexOverlap(a.footprint, b.footprint, TOUCH_TOLERANCE)

export function levelConflicts(level: Level, rooms: RoomFact[]): Conflict[] {
  const conflicts: Conflict[] = []
  const wallsById = new Map(level.walls.map((w) => [w.id, w]))

  for (const o of level.openings) {
    const wall = wallsById.get(o.wallId)
    if (!wall) {
      conflicts.push({ kind: 'openingWithoutWall', openingId: o.id, wallId: o.wallId })
      continue
    }
    const length = wallLength(wall)
    const centre = o.offset * length
    if (centre - o.width / 2 < -1e-6 || centre + o.width / 2 > length + 1e-6) {
      conflicts.push({ kind: 'openingDoesNotFit', openingId: o.id, wallId: wall.id })
    }
  }

  const items = level.items
    .map((item) => ({ item, solid: itemSolid(item) }))
    .filter((x) => isSolidItem(x.solid))
  const walls = level.walls.map((w) => ({
    wall: w,
    solids: wallSolids(w, level.openings, wallHeightOf(w, level)),
  }))
  for (const { item, solid } of items) {
    const wall = walls.find((w) => w.solids.some((s) => overlaps(solid, s)))
    if (wall) conflicts.push({ kind: 'itemInWall', itemId: item.id, wallId: wall.wall.id })
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (overlaps(items[i].solid, items[j].solid)) {
        const ids = [items[i].item.id, items[j].item.id].sort() as [string, string]
        conflicts.push({ kind: 'itemsOverlap', itemIds: ids })
      }
    }
  }
  if (rooms.length > 0) {
    for (const item of level.items) {
      if (!rooms.some((r) => r.itemIds.includes(item.id))) {
        conflicts.push({ kind: 'itemOutsideRooms', itemId: item.id })
      }
    }
  }
  return conflicts
}

export function describeLevel(level: Level): LevelFacts {
  const rooms = levelRooms(level)
  const itemRoom: Record<string, string | null> = {}
  for (const item of level.items) {
    itemRoom[item.id] = rooms.find((r) => r.itemIds.includes(item.id))?.id ?? null
  }
  return {
    levelId: level.id,
    area: editingArea(level),
    rooms,
    itemRoom,
    conflicts: levelConflicts(level, rooms),
  }
}

export function describeHome(home: HomeV1): HomeFacts {
  return { levels: home.levels.map(describeLevel) }
}

// A stable key per conflict, so "is this conflict new?" can be asked. An item
// in a wall is keyed by the item only: splitting or replacing the wall it
// already stood in doesn't make the conflict new.
export function conflictKey(c: Conflict): string {
  switch (c.kind) {
    case 'itemInWall':
      return `itemInWall:${c.itemId}`
    case 'itemsOverlap':
      return `itemsOverlap:${c.itemIds.join('|')}`
    case 'itemOutsideRooms':
      return `itemOutsideRooms:${c.itemId}`
    case 'openingDoesNotFit':
      return `openingDoesNotFit:${c.openingId}`
    case 'openingWithoutWall':
      return `openingWithoutWall:${c.openingId}`
  }
}

// Words for a person (and for an agent that sent the command).
export function describeConflict(c: Conflict, level: Level): string {
  const name = (id: string) => {
    const item = level.items.find((i) => i.id === id)
    return item?.name ? `"${item.name}"` : `item ${id}`
  }
  switch (c.kind) {
    case 'itemInWall':
      return `${name(c.itemId)} would be inside a wall.`
    case 'itemsOverlap':
      return `${name(c.itemIds[0])} and ${name(c.itemIds[1])} would overlap.`
    case 'itemOutsideRooms':
      return `${name(c.itemId)} would be outside every room.`
    case 'openingDoesNotFit':
      return `Opening ${c.openingId} doesn't fit on its wall.`
    case 'openingWithoutWall':
      return `Opening ${c.openingId} has no wall ${c.wallId}.`
  }
}
