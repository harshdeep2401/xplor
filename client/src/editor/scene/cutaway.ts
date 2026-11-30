// Dollhouse cutaway (P3.4, answer 3 option C): the walls whose outside faces
// the camera are hidden, with their doors and windows, so the rooms can be
// seen into from any side. Pure, in world coordinates on the floor plane
// (x, z = plan x, y): the 3D view (editor/home3d/homeScene) applies it.
//
// The hidden set changes only when the camera's direction crosses into another
// of CUTAWAY_SECTORS sectors, so orbiting doesn't make walls flicker and the
// shadow maps are redrawn only at a sector change.

export interface FloorVector {
  x: number
  z: number
}

// The parts of a scene-v1 wall the rule reads.
export interface CutawaySource {
  id: string
  start: FloorVector
  end: FloorVector
  // Which side looks outside ('left' = the side of the normal (-dz, dx)).
  exteriorSide?: 'left' | 'right'
}

export interface CutawayWall {
  id: string
  // Unit vector from the wall out of the home.
  outward: FloorVector
}

// Eight sectors of 45°: a camera straight in front of a side hides that side;
// one over a corner hides both sides that meet there.
export const CUTAWAY_SECTORS = 8
// A wall is hidden when its outside turns toward the sector by more than this
// (cosine of the angle between them: 0.3 ≈ 73°). Side walls seen edge-on stay.
export const FACING_MIN = 0.3

const SECTOR_ANGLE = (2 * Math.PI) / CUTAWAY_SECTORS

// The sector the camera looks from, given its viewing direction (where it
// looks, on the floor plane). Looking straight down there is none.
export function viewSector(forward: FloorVector): number | null {
  if (Math.hypot(forward.x, forward.z) < 1e-6) return null
  // The camera stands on the side opposite to where it looks.
  const angle = Math.atan2(-forward.z, -forward.x)
  const sector = Math.round(angle / SECTOR_ANGLE) % CUTAWAY_SECTORS
  return (sector + CUTAWAY_SECTORS) % CUTAWAY_SECTORS
}

export function sectorDirection(sector: number): FloorVector {
  const angle = sector * SECTOR_ANGLE
  return { x: Math.cos(angle), z: Math.sin(angle) }
}

// Every wall's outward direction. Walls with an outside face (a room on one
// side only) use it; walls inside the home (rooms on both sides) never hide.
// A plan without any outside face (no rooms traced) uses the direction away
// from the middle of all its walls instead, so the cutaway still works.
export function cutawayWalls(walls: CutawaySource[]): CutawayWall[] {
  const unit = (v: FloorVector): FloorVector | null => {
    const length = Math.hypot(v.x, v.z)
    return length < 1e-9 ? null : { x: v.x / length, z: v.z / length }
  }
  const leftOf = (w: CutawaySource) => unit({ x: -(w.end.z - w.start.z), z: w.end.x - w.start.x })

  const sided = walls.filter((w) => w.exteriorSide)
  if (sided.length > 0) {
    return sided.flatMap((w) => {
      const left = leftOf(w)
      if (!left) return []
      const sign = w.exteriorSide === 'left' ? 1 : -1
      return [{ id: w.id, outward: { x: left.x * sign, z: left.z * sign } }]
    })
  }

  const mid = (w: CutawaySource) => ({
    x: (w.start.x + w.end.x) / 2,
    z: (w.start.z + w.end.z) / 2,
  })
  const middle = walls.reduce(
    (sum, w) => ({ x: sum.x + mid(w).x / walls.length, z: sum.z + mid(w).z / walls.length }),
    { x: 0, z: 0 },
  )
  return walls.flatMap((w) => {
    const left = leftOf(w)
    const m = mid(w)
    const away = { x: m.x - middle.x, z: m.z - middle.z }
    if (!left || Math.hypot(away.x, away.z) < 1e-9) return []
    const sign = left.x * away.x + left.z * away.z >= 0 ? 1 : -1
    return [{ id: w.id, outward: { x: left.x * sign, z: left.z * sign } }]
  })
}

// The ids of the walls to hide for a camera in `sector` (none without one).
export function hiddenWallIds(walls: CutawayWall[], sector: number | null): string[] {
  if (sector === null) return []
  const toward = sectorDirection(sector)
  return walls
    .filter((w) => w.outward.x * toward.x + w.outward.z * toward.z > FACING_MIN)
    .map((w) => w.id)
}
