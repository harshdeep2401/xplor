import { describe, expect, test } from 'vitest'
import { boundsOf } from './geometry'
import { isSolidItem, itemSolid, thicken, wallSolids } from './solids'
import { sofa, wall } from './fixtures/home'

describe('item solids', () => {
  test('an unrotated item: its footprint is baseSize x scale around its position', () => {
    const s = itemSolid(sofa('s', 1, 1, { scale: { x: 1.5, y: 1, z: 1 } }))
    expect(boundsOf(s.footprint)).toEqual({ minX: -0.5, minY: 0.55, maxX: 2.5, maxY: 1.45 })
    expect(s.bottom).toBe(0)
    expect(s.top).toBeCloseTo(0.8)
  })

  test('a quarter turn (rotation y) swaps width and depth on the plan', () => {
    const s = itemSolid(sofa('s', 0, 0, { rotation: { x: 0, y: Math.PI / 2, z: 0 } }))
    const b = boundsOf(s.footprint)!
    expect(b.maxX - b.minX).toBeCloseTo(0.9)
    expect(b.maxY - b.minY).toBeCloseTo(2)
  })

  test('tipped over (rotation z) the item lies on its side', () => {
    const s = itemSolid(sofa('s', 0, 0, { rotation: { x: 0, y: 0, z: Math.PI / 2 } }))
    expect(s.top - s.bottom).toBeCloseTo(2)
    const tilted = itemSolid(sofa('s', 0, 0, { rotation: { x: Math.PI / 2, y: 0, z: 0 } }))
    expect(tilted.top - tilted.bottom).toBeCloseTo(0.9)
  })

  test('elevation lifts it; a rug is not solid', () => {
    const lifted = itemSolid(sofa('s', 0, 0, { position: { x: 0, y: 0, elevation: 1 } }))
    expect(lifted.bottom).toBe(1)
    const rug = itemSolid(sofa('r', 0, 0, { baseSize: { x: 2, y: 0.01, z: 3 } }))
    expect(isSolidItem(rug)).toBe(false)
    expect(isSolidItem(lifted)).toBe(true)
  })
})

describe('wall solids', () => {
  const w = wall('w', 0, 0, 4, 0)

  test('a plain wall is one full-height slab', () => {
    const [s, ...rest] = wallSolids(w, [], 2.7)
    expect(rest).toEqual([])
    expect(boundsOf(s.footprint)).toEqual({ minX: 0, minY: -0.1, maxX: 4, maxY: 0.1 })
    expect([s.bottom, s.top]).toEqual([0, 2.7])
  })

  test('a door leaves a gap with wall above it; a window leaves wall below and above', () => {
    const door = {
      id: 'd',
      type: 'door' as const,
      wallId: 'w',
      offset: 0.25,
      width: 1,
      height: 2.1,
    }
    const window = {
      id: 'n',
      type: 'window' as const,
      wallId: 'w',
      offset: 0.75,
      width: 1,
      height: 1.2,
      sillHeight: 0.9,
    }
    const pieces = wallSolids(w, [door, window, { ...door, id: 'x', wallId: 'other' }], 2.7).map(
      (s) => ({ ...boundsOf(s.footprint)!, bottom: s.bottom, top: s.top }),
    )
    const span = (minX: number, maxX: number, bottom: number, top: number) =>
      expect(pieces).toContainEqual(
        expect.objectContaining({
          minX: expect.closeTo(minX),
          maxX: expect.closeTo(maxX),
          bottom,
          top,
        }),
      )
    span(0, 0.5, 0, 2.7)
    span(0.5, 1.5, 2.1, 2.7) // over the door
    span(1.5, 2.5, 0, 2.7)
    span(2.5, 3.5, 0, 0.9) // under the window
    expect(pieces.some((p) => p.minX > 2.4 && p.maxX < 3.6 && p.bottom === 2.1)).toBe(true)
    span(3.5, 4, 0, 2.7)
    // No piece fills the door gap at floor level.
    expect(pieces.some((p) => p.minX >= 0.5 && p.maxX <= 1.5 && p.bottom === 0)).toBe(false)
  })

  test('a curved wall becomes one quad per segment; zero-length segments are skipped', () => {
    expect(wallSolids({ ...w, curvature: 1 }, [], 2.7)).toHaveLength(16)
    expect(
      thicken(
        [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0.2,
      ),
    ).toHaveLength(1)
  })
})
