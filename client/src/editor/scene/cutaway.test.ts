import { describe, expect, test } from 'vitest'
import {
  CUTAWAY_SECTORS,
  cutawayWalls,
  hiddenWallIds,
  sectorDirection,
  viewSector,
  type CutawaySource,
} from './cutaway'

// A 4 × 3 m room drawn clockwise on the plan (x right, z down the screen):
// each wall's outside is its 'right' side, except where the test says.
const wall = (
  id: string,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  exteriorSide?: 'left' | 'right',
): CutawaySource => ({
  id,
  start: { x: x1, z: z1 },
  end: { x: x2, z: z2 },
  ...(exteriorSide ? { exteriorSide } : {}),
})

const box = [
  wall('north', 0, 0, 4, 0, 'right'),
  wall('east', 4, 0, 4, 3, 'right'),
  wall('south', 4, 3, 0, 3, 'right'),
  wall('west', 0, 3, 0, 0, 'right'),
]

// Looking at the middle of the room from `at` (floor plane).
const lookingFrom = (at: { x: number; z: number }) => viewSector({ x: 2 - at.x, z: 1.5 - at.z })

describe('viewSector', () => {
  test('the side the camera looks from, in 45° steps', () => {
    // Looking toward -x: the camera is on the +x side (sector 0).
    expect(viewSector({ x: -1, z: 0 })).toBe(0)
    expect(viewSector({ x: 0, z: -1 })).toBe(2)
    expect(viewSector({ x: 1, z: 0 })).toBe(4)
    expect(viewSector({ x: 0, z: 1 })).toBe(6)
    expect(viewSector({ x: -1, z: -1 })).toBe(1)
    expect(viewSector({ x: 1, z: -1 })).toBe(3)
    expect(viewSector({ x: 1, z: 1 })).toBe(5)
    expect(viewSector({ x: -1, z: 1 })).toBe(7)
  })

  test('stays in a sector up to its edges; looking straight down has none', () => {
    const turned = (deg: number) => {
      const a = (deg * Math.PI) / 180
      return viewSector({ x: -Math.cos(a), z: -Math.sin(a) })
    }
    expect(turned(22)).toBe(0)
    expect(turned(-22)).toBe(0)
    expect(turned(23)).toBe(1)
    expect(turned(-23)).toBe(CUTAWAY_SECTORS - 1)
    expect(viewSector({ x: 0, z: 0 })).toBeNull()
  })

  test('sectorDirection points to the camera side', () => {
    expect(sectorDirection(0).x).toBeCloseTo(1)
    expect(sectorDirection(2).z).toBeCloseTo(1)
    expect(sectorDirection(5).x).toBeCloseTo(-Math.SQRT1_2)
  })
})

describe('cutawayWalls + hiddenWallIds', () => {
  const walls = cutawayWalls(box)

  test('outward directions from the outside face', () => {
    const out = Object.fromEntries(walls.map((w) => [w.id, w.outward]))
    // Right of +x is -z (the left is (-dz, dx) = +z).
    expect(out.north.z).toBeCloseTo(-1)
    expect(out.east.x).toBeCloseTo(1)
    expect(out.south.z).toBeCloseTo(1)
    expect(out.west.x).toBeCloseTo(-1)
  })

  test('the camera in front of a side hides that side only', () => {
    expect(hiddenWallIds(walls, lookingFrom({ x: 2, z: 10 }))).toEqual(['south'])
    expect(hiddenWallIds(walls, lookingFrom({ x: 10, z: 1.5 }))).toEqual(['east'])
    expect(hiddenWallIds(walls, lookingFrom({ x: 2, z: -10 }))).toEqual(['north'])
    expect(hiddenWallIds(walls, lookingFrom({ x: -10, z: 1.5 }))).toEqual(['west'])
  })

  test('over a corner, both sides that meet there', () => {
    expect(hiddenWallIds(walls, lookingFrom({ x: 12, z: 11 })).sort()).toEqual(['east', 'south'])
    expect(hiddenWallIds(walls, lookingFrom({ x: -8, z: -8 })).sort()).toEqual(['north', 'west'])
  })

  test('no sector, nothing hidden', () => {
    expect(hiddenWallIds(walls, null)).toEqual([])
  })

  test('walls inside the home never hide; a slanted outside wall does', () => {
    const withInner = cutawayWalls([
      ...box,
      wall('middle', 2, 0, 2, 3),
      wall('corner', 4, 2, 3, 3, 'right'),
    ])
    expect(withInner.map((w) => w.id)).not.toContain('middle')
    const hidden = hiddenWallIds(withInner, lookingFrom({ x: 2, z: 10 }))
    expect(hidden.sort()).toEqual(['corner', 'south'])
    // The left of (4,2)→(3,3) is (-1, -1)/√2; its outside (right) is (1, 1)/√2.
    const corner = withInner.find((w) => w.id === 'corner')!
    expect(corner.outward.x).toBeCloseTo(Math.SQRT1_2)
    expect(corner.outward.z).toBeCloseTo(Math.SQRT1_2)
  })

  test('no outside faces (no rooms traced): away from the middle of the walls', () => {
    const bare = cutawayWalls(box.map(({ exteriorSide: _side, ...w }) => w))
    expect(bare.map((w) => w.id)).toEqual(['north', 'east', 'south', 'west'])
    expect(hiddenWallIds(bare, lookingFrom({ x: 2, z: 10 }))).toEqual(['south'])
    expect(hiddenWallIds(bare, lookingFrom({ x: -10, z: 1.5 }))).toEqual(['west'])
  })

  test('zero-length walls and a wall through the middle are skipped', () => {
    expect(cutawayWalls([wall('dot', 1, 1, 1, 1, 'left')])).toEqual([])
    expect(cutawayWalls([wall('dot', 1, 1, 1, 1)])).toEqual([])
    expect(cutawayWalls([wall('only', 0, 0, 4, 0)])).toEqual([])
    expect(cutawayWalls([])).toEqual([])
  })
})
