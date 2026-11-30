// Where an open door's leaf stands: one rule for the 3D fixture that draws it
// and for walking, where it blocks. Pure.
//
// A door looks like the 2D plan draws it: open at 90°, hinged at the edge
// nearer the wall's start, the leaf standing out on the wall's right. In the
// wall's local frame: u along the wall from its start, across = the side of
// the plan normal (-dy, dx) (the wall's 'left'), so the leaf has across < 0.
import { pathLength, wallPath } from './geometry'
import type { Solid } from './solids'
import type { Opening, Point, Wall } from './types'

// Door casing profile and leaf thickness (metres).
export const DOOR_FRAME_WIDTH = 0.05
export const DOOR_LEAF_THICKNESS = 0.04

export interface DoorLeaf {
  // Along the wall from its start, [from, to] (from = the hinge side).
  u: [number, number]
  // Across the wall from its centre line, [from, to] (negative = right side).
  across: [number, number]
  height: number
}

// The leaf of a door of `width` × `height` centred `centreU` metres along a
// wall of `wallThickness`, or null when the opening is too small for a frame.
export function doorLeafLocal(
  centreU: number,
  width: number,
  height: number,
  wallThickness: number,
): DoorLeaf | null {
  const fw = DOOR_FRAME_WIDTH
  if (width <= 2 * fw || height <= 2 * fw) return null
  const hinge = centreU - width / 2 + fw
  const leafWidth = width - 2 * fw
  return {
    u: [hinge, hinge + DOOR_LEAF_THICKNESS],
    across: [-(wallThickness / 2 + leafWidth), -wallThickness / 2],
    height: height - fw,
  }
}

// The open leaf of a door on a straight wall, as a solid on the plan. Curved
// walls get no door fixtures (the 3D view draws them whole), so no leaf.
export function doorLeafSolid(wall: Wall, opening: Opening): Solid | null {
  if (opening.type !== 'door' || opening.wallId !== wall.id || wall.curvature) return null
  const length = pathLength(wallPath(wall))
  if (length <= 0) return null
  const leaf = doorLeafLocal(opening.offset * length, opening.width, opening.height, wall.thickness)
  if (!leaf) return null
  const dx = (wall.end.x - wall.start.x) / length
  const dy = (wall.end.y - wall.start.y) / length
  const at = (u: number, across: number): Point => ({
    x: wall.start.x + u * dx - across * dy,
    y: wall.start.y + u * dy + across * dx,
  })
  const [u0, u1] = leaf.u
  const [a0, a1] = leaf.across
  return {
    footprint: [at(u0, a0), at(u1, a0), at(u1, a1), at(u0, a1)],
    bottom: 0,
    top: leaf.height,
  }
}
