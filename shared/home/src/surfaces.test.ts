import { describe, expect, test } from 'vitest'
import { levelRooms } from './describe'
import { home, room4x3, wall } from './fixtures/home'
import { homeToSceneV1 } from './scene'
import { DEFAULT_STYLE, STYLES, STYLE_NAMES, isStyle, withDefaultStyle } from './styles'
import {
  ALL_SURFACE_MATERIAL_IDS,
  SURFACE_MATERIALS,
  exteriorSideOf,
  exteriorSides,
  floorMaterialFor,
  surfaceSet,
} from './surfaces'
import type { Level, Wall } from './types'

// room4x3: w1 top (0,0)→(4,0), w2 right, w3 bottom (4,3)→(0,3), w4 left.
// Walking a wall from start to end, 'left' is the side of (-dy, dx): for w1
// that is +y, into the room, so its outside face is on the right.
const level = (walls: Wall[], extra: Partial<Level> = {}): Level => ({
  ...home({ walls }).levels[0],
  ...extra,
})

describe('exteriorSideOf', () => {
  test('the outer walls of a room face out on the side away from it', () => {
    const lv = level(room4x3())
    expect(exteriorSides(lv, levelRooms(lv))).toEqual({
      w1: 'right',
      w2: 'right',
      w3: 'right',
      w4: 'right',
    })
  })

  test('a wall drawn the other way round faces out on its left', () => {
    const walls = room4x3().map((w) => (w.id === 'w1' ? wall('w1', 4, 0, 0, 0) : w))
    const lv = level(walls)
    expect(exteriorSideOf(walls[0], levelRooms(lv))).toBe('left')
  })

  test('a wall between two rooms, and one standing free, face nowhere outside', () => {
    // Two rooms side by side sharing the wall at x = 4.
    const walls = [
      wall('a1', 0, 0, 4, 0),
      wall('b1', 4, 0, 8, 0),
      wall('b2', 8, 0, 8, 3),
      wall('b3', 8, 3, 4, 3),
      wall('a3', 4, 3, 0, 3),
      wall('a4', 0, 3, 0, 0),
      wall('mid', 4, 0, 4, 3),
      wall('free', 20, 0, 22, 0),
    ]
    const lv = level(walls)
    const sides = exteriorSides(lv, levelRooms(lv))
    expect(sides.mid).toBeNull()
    expect(sides.free).toBeNull()
    expect(sides.b2).toBe('right')
  })

  test('a curved outer wall is probed along its chord, like the rooms are traced', () => {
    const walls = room4x3().map((w) => (w.id === 'w1' ? { ...w, curvature: -0.5 } : w))
    const lv = level(walls)
    expect(exteriorSideOf(walls[0], levelRooms(lv))).toBe('right')
  })

  test('a zero-length wall has no side', () => {
    expect(exteriorSideOf(wall('dot', 1, 1, 1, 1), [])).toBeNull()
  })
})

test('wet rooms get tile floors, all others wood', () => {
  expect(floorMaterialFor('kitchen')).toBe(SURFACE_MATERIALS.floorTile)
  expect(floorMaterialFor('bathroom')).toBe(SURFACE_MATERIALS.floorTile)
  for (const type of ['living', 'bedroom', 'dining', 'office', 'hallway', 'other'] as const) {
    expect(floorMaterialFor(type)).toBe(SURFACE_MATERIALS.floorWood)
  }
})

test('scene-v1 carries floor materials, outside faces and the surface colours', () => {
  const doc = home({
    walls: room4x3(),
    labels: [{ id: 'l', position: { x: 2, y: 1.5 }, text: 'Kitchen' }],
  })
  const scene = homeToSceneV1(doc)
  expect(scene.rooms?.[0]).toMatchObject({ type: 'kitchen', materialId: 'floor-tile' })
  expect(scene.walls?.find((w) => w.id === 'w1')).toMatchObject({
    materialId: 'wall-default',
    exteriorSide: 'right',
    exteriorMaterialId: 'wall-exterior',
  })
  const ids = scene.materials?.map((m) => m.id)
  expect(ids).toEqual(
    expect.arrayContaining(['wall-default', 'wall-exterior', 'floor-wood', 'floor-tile']),
  )
})

describe('styles (P5.4)', () => {
  test('style names and the guard', () => {
    expect(Object.keys(STYLE_NAMES)).toEqual([...STYLES])
    expect(isStyle('modern')).toBe(true)
    expect(isStyle('baroque')).toBe(false)
    expect(isStyle(3)).toBe(false)
  })

  test('the default style (P5.6): modern, given to a new home without one', () => {
    expect(DEFAULT_STYLE).toBe('modern')
    const plain = home()
    expect(withDefaultStyle(plain)).toEqual({ ...plain, style: 'modern' })
    expect(plain).not.toHaveProperty('style')
    const classic = { ...plain, style: 'classic' as const }
    expect(withDefaultStyle(classic)).toBe(classic)
  })

  test('no style and simple keep the default set; others change wall paint and wood only', () => {
    expect(surfaceSet()).toEqual(SURFACE_MATERIALS)
    expect(surfaceSet('simple')).toEqual(SURFACE_MATERIALS)
    const walls = new Set<string>()
    const woods = new Set<string>()
    for (const style of STYLES) {
      const set = surfaceSet(style)
      expect(set.floorTile).toBe(SURFACE_MATERIALS.floorTile)
      expect(set.wallExterior).toBe(SURFACE_MATERIALS.wallExterior)
      walls.add(set.wall)
      woods.add(set.floorWood)
    }
    expect(walls.size).toBe(4)
    expect(woods.size).toBe(4)
    expect(ALL_SURFACE_MATERIAL_IDS).toHaveLength(10)
    expect(floorMaterialFor('bedroom', 'classic')).toBe('floor-wood-classic')
    expect(floorMaterialFor('bathroom', 'classic')).toBe(SURFACE_MATERIALS.floorTile)
  })

  test("scene-v1 uses the style's walls, floors and base materials", () => {
    const doc = home({
      walls: room4x3(),
      labels: [{ id: 'l', position: { x: 2, y: 1.5 }, text: 'Bedroom' }],
    })
    const plain = homeToSceneV1(doc)
    const styled = homeToSceneV1({ ...doc, style: 'scandinavian' })
    expect(styled.rooms?.[0].materialId).toBe('floor-wood-scandinavian')
    expect(styled.walls?.[0]).toMatchObject({
      materialId: 'wall-scandinavian',
      exteriorMaterialId: 'wall-exterior',
    })
    expect(styled.materials?.map((m) => m.id)).toEqual([
      'wall-scandinavian',
      'wall-exterior',
      'floor-wood-scandinavian',
      'floor-tile',
    ])
    for (const m of styled.materials ?? []) expect(m.color).toMatch(/^#[0-9a-f]{6}$/)
    // Simple is today's look, exactly.
    expect(homeToSceneV1({ ...doc, style: 'simple' })).toEqual(plain)
  })
})
