import { describe, expect, test } from 'vitest'
import { fitOpenings } from './fitOpenings'
import type { CanvasV2, CanvasV2Opening, CanvasV2Wall } from './types'

const wall = (id: string, x1: number, y1: number, x2: number, y2: number): CanvasV2Wall => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 10,
})
const opening = (wallId: string, offset: number, width: number): CanvasV2Opening => ({
  id: 'o1',
  type: 'window',
  wallId,
  offset,
  width,
  height: 1.2,
})
const canvas = (walls: CanvasV2Wall[], openings: CanvasV2Opening[]): CanvasV2 => ({
  version: 'canvas-v2',
  scale: { pixelsPerMetre: 40 },
  wallHeight: 2.7,
  walls,
  openings,
})
const only = (c: CanvasV2) => c.openings![0]

describe('fitOpenings', () => {
  test('leaves an opening that fits exactly as it is', () => {
    const o = opening('a', 0.5, 40)
    expect(only(fitOpenings(canvas([wall('a', 0, 0, 100, 0)], [o])))).toBe(o)
  })

  test('slides an overhanging opening back inside its wall', () => {
    // Centre at 90 on a 100 px wall, 40 wide: 10 px past the end.
    const fitted = only(fitOpenings(canvas([wall('a', 0, 0, 100, 0)], [opening('a', 0.9, 40)])))
    expect(fitted).toMatchObject({ wallId: 'a', width: 40 })
    expect(fitted.offset).toBeCloseTo(0.8)
  })

  test('moves an opening across a split onto the piece where it fits', () => {
    // One line split at x=50 (a T-junction); a 60 px window centred at 45 on the
    // 50 px piece a, which can't hold it. On b it fits with its centre at 80.
    const walls = [wall('a', 0, 0, 50, 0), wall('b', 50, 0, 300, 0), wall('t', 50, 0, 50, 200)]
    const fitted = only(fitOpenings(canvas(walls, [opening('a', 0.9, 60)])))
    expect(fitted).toMatchObject({ wallId: 'b', width: 60 })
    expect(fitted.offset).toBeCloseTo(30 / 250)
  })

  test('prefers the smallest shift when it fits on more than one piece', () => {
    // Centre 90 on a 100 px piece: 20 px back on a, 40 px forward on b.
    const walls = [wall('a', 0, 0, 100, 0), wall('b', 100, 0, 300, 0)]
    const fitted = only(fitOpenings(canvas(walls, [opening('a', 0.9, 60)])))
    expect(fitted.wallId).toBe('a')
    expect(fitted.offset).toBeCloseTo(0.7)
  })

  test('works on a piece drawn the other way round', () => {
    const walls = [wall('a', 0, 0, 50, 0), wall('b', 300, 0, 50, 0)]
    const fitted = only(fitOpenings(canvas(walls, [opening('a', 0.9, 60)])))
    expect(fitted.wallId).toBe('b')
    expect(fitted.offset).toBeCloseTo(220 / 250) // centre at x=80, measured from x=300
  })

  test('shrinks an opening that fits on no piece to the piece it overlaps most', () => {
    const walls = [wall('a', 0, 0, 50, 0), wall('b', 50, 0, 90, 0)]
    // 120 px wide, centred at 40: overlaps a by 50, b by 40.
    const fitted = only(fitOpenings(canvas(walls, [opening('a', 0.8, 120)])))
    expect(fitted).toMatchObject({ wallId: 'a', width: 50 })
    expect(fitted.offset).toBeCloseTo(0.5)
  })

  test('ignores parallel walls on another line and curved walls', () => {
    const walls = [
      wall('a', 0, 0, 100, 0),
      wall('p', 100, 20, 300, 20), // parallel, 20 px away
      { ...wall('c', 100, 0, 300, 0), curvature: 30 },
    ]
    const fitted = only(fitOpenings(canvas(walls, [opening('a', 1, 60)])))
    expect(fitted).toMatchObject({ wallId: 'a', width: 60 })
    expect(fitted.offset).toBeCloseTo(0.7)
  })

  test('leaves an opening whose wall is gone, and a canvas without openings', () => {
    const o = opening('gone', 0.5, 40)
    expect(only(fitOpenings(canvas([wall('a', 0, 0, 100, 0)], [o])))).toBe(o)
    expect(fitOpenings({ ...canvas([], []), openings: undefined }).openings).toEqual([])
  })
})
