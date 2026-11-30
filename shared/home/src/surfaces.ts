// Surfaces of a level for the 3D look (P2.3), DERIVED like rooms, never stored:
// which face of each wall looks outside, and which material a floor or wall
// face gets. Pure: homeToSceneV1 puts the result into scene-v1, so the 3D
// view, GLB export and later renders agree.
import { pointInPolygon } from './geometry'
import type { RoomFact } from './describe'
import type { Level, Point, RoomType, Wall } from './types'

// Which side of a wall (walking from its start to its end) faces outside:
// 'left' is the side of the normal (-dy, dx) on the plan.
export type WallSide = 'left' | 'right'

export const SURFACE_MATERIALS = {
  wall: 'wall-default',
  wallExterior: 'wall-exterior',
  floorWood: 'floor-wood',
  floorTile: 'floor-tile',
} as const

// Wet rooms get tiles; every other room (unknown ones too) gets wood.
const TILED: ReadonlySet<RoomType> = new Set(['kitchen', 'bathroom'])

export const floorMaterialFor = (type: RoomType): string =>
  TILED.has(type) ? SURFACE_MATERIALS.floorTile : SURFACE_MATERIALS.floorWood

// How far past a wall's face the probe points sit, in metres.
const PROBE_PAST_FACE_M = 0.05
// Where along the wall it is probed (fractions of its length).
const PROBES = [0.25, 0.5, 0.75]

// The side of `wall` that faces outside: a room on one side and no room on
// the other (at most probe points). Walls inside the home (rooms on both sides)
// and free-standing ones (rooms on neither) have none. Probed along the chord
// (start to end) even for a curved wall: rooms are traced along chords too.
export function exteriorSideOf(wall: Wall, rooms: Pick<RoomFact, 'polygon'>[]): WallSide | null {
  const dx = wall.end.x - wall.start.x
  const dy = wall.end.y - wall.start.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  const left: Point = { x: -dy / length, y: dx / length }
  const reach = wall.thickness / 2 + PROBE_PAST_FACE_M
  const inRoom = (p: Point) => rooms.some((r) => pointInPolygon(p, r.polygon))
  let lefts = 0
  let rights = 0
  for (const t of PROBES) {
    const at = { x: wall.start.x + dx * t, y: wall.start.y + dy * t }
    const l = inRoom({ x: at.x + left.x * reach, y: at.y + left.y * reach })
    const r = inRoom({ x: at.x - left.x * reach, y: at.y - left.y * reach })
    if (l && !r) rights++
    else if (r && !l) lefts++
  }
  const majority = Math.floor(PROBES.length / 2) + 1
  return lefts >= majority ? 'left' : rights >= majority ? 'right' : null
}

// Every wall of the level with its outside face, if any.
export function exteriorSides(
  level: Pick<Level, 'walls'>,
  rooms: Pick<RoomFact, 'polygon'>[],
): Record<string, WallSide | null> {
  return Object.fromEntries(level.walls.map((w) => [w.id, exteriorSideOf(w, rooms)]))
}
