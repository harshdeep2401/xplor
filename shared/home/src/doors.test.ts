import { describe, expect, test } from 'vitest'
import { DOOR_FRAME_WIDTH, doorLeafLocal, doorLeafSolid } from './doors'
import { boundsOf } from './geometry'
import { wall } from './fixtures/home'
import type { Opening } from './types'

const door = (extra: Partial<Opening> = {}): Opening => ({
  id: 'd',
  type: 'door',
  wallId: 'w',
  offset: 0.5,
  width: 0.9,
  height: 2.1,
  ...extra,
})

describe('doorLeafLocal', () => {
  test('hinged inside the casing at the start-side edge, out on the right, square to the wall', () => {
    const leaf = doorLeafLocal(1.5, 0.9, 2.1, 0.12)!
    expect(leaf.u[0]).toBeCloseTo(1.05 + DOOR_FRAME_WIDTH)
    expect(leaf.u[1] - leaf.u[0]).toBeCloseTo(0.04)
    expect(leaf.across[1]).toBeCloseTo(-0.06)
    expect(leaf.across[1] - leaf.across[0]).toBeCloseTo(0.9 - 2 * DOOR_FRAME_WIDTH)
    expect(leaf.height).toBeCloseTo(2.1 - DOOR_FRAME_WIDTH)
  })

  test('no leaf when the opening is too small for its frame', () => {
    expect(doorLeafLocal(1, 0.08, 2, 0.1)).toBeNull()
    expect(doorLeafLocal(1, 0.9, 0.1, 0.1)).toBeNull()
  })
})

describe('doorLeafSolid', () => {
  test('on the plan: the right of a wall running +y is +x', () => {
    const s = doorLeafSolid({ ...wall('w', 5, 0, 5, 3.5), thickness: 0.12 }, door())!
    const b = boundsOf(s.footprint)!
    expect(b.minX).toBeCloseTo(5.06)
    expect(b.maxX).toBeCloseTo(5.06 + 0.8)
    expect(b.minY).toBeCloseTo(1.75 - 0.45 + DOOR_FRAME_WIDTH)
    expect(b.maxY - b.minY).toBeCloseTo(0.04)
    expect([s.bottom, s.top]).toEqual([0, 2.1 - DOOR_FRAME_WIDTH])
  })

  test('windows, other walls, curved and zero-length walls and tiny doors have none', () => {
    const w = wall('w', 0, 0, 4, 0)
    expect(doorLeafSolid(w, door({ type: 'window', sillHeight: 0.9 }))).toBeNull()
    expect(doorLeafSolid(w, door({ wallId: 'other' }))).toBeNull()
    expect(doorLeafSolid({ ...w, curvature: 0.5 }, door())).toBeNull()
    expect(doorLeafSolid(wall('w', 1, 1, 1, 1), door())).toBeNull()
    expect(doorLeafSolid(w, door({ width: 0.05 }))).toBeNull()
  })
})
