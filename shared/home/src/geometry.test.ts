import { describe, expect, test } from 'vitest'
import {
  boundsOf,
  convexHull,
  convexOverlap,
  distanceToSegment,
  locateOnWall,
  pathLength,
  pointAlongWall,
  pointInPolygon,
  projectParam,
  signedArea,
  wallLength,
  wallPath,
} from './geometry'
import { wall } from './fixtures/home'

const square = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
]

describe('segments', () => {
  test('projectParam clamps to the segment and handles a zero-length one', () => {
    const s = { x: 0, y: 0 }
    const e = { x: 10, y: 0 }
    expect(projectParam({ x: 5, y: 3 }, s, e)).toBe(0.5)
    expect(projectParam({ x: -5, y: 0 }, s, e)).toBe(0)
    expect(projectParam({ x: 50, y: 0 }, s, e)).toBe(1)
    expect(projectParam({ x: 1, y: 1 }, s, s)).toBe(0)
  })

  test('distanceToSegment measures to the nearest point of the segment', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3)
    expect(distanceToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
  })
})

describe('walls', () => {
  test('a straight wall is its two ends', () => {
    const w = wall('a', 0, 0, 4, 0)
    expect(wallPath(w)).toEqual([w.start, w.end])
    expect(wallLength(w)).toBe(4)
    expect(pointAlongWall(w, 0.25)).toEqual({ x: 1, y: 0 })
    expect(pointAlongWall(w, 2)).toEqual({ x: 4, y: 0 })
  })

  test('a curved wall bulges to the left of start->end and is longer than its chord', () => {
    const w = { ...wall('a', 0, 0, 4, 0), curvature: 1 }
    const path = wallPath(w)
    expect(path.length).toBe(17)
    // The Bezier's middle is half the control offset from the chord.
    expect(path[8].x).toBeCloseTo(2)
    expect(path[8].y).toBeCloseTo(0.5)
    expect(wallLength(w)).toBeGreaterThan(4)
    expect(pointAlongWall(w, 0.5).y).toBeCloseTo(0.5, 1)
  })

  test('locateOnWall gives the offset along the wall and the distance off it', () => {
    const w = wall('a', 0, 0, 4, 0)
    expect(locateOnWall(w, { x: 3, y: 0.5 })).toEqual({ offset: 0.75, distance: 0.5 })
    const curved = { ...w, curvature: 1 }
    const hit = locateOnWall(curved, { x: 2, y: 0.5 })
    expect(hit.offset).toBeCloseTo(0.5, 1)
    expect(hit.distance).toBeLessThan(0.01)
  })

  test('pathLength of a single point is zero', () => {
    expect(pathLength([{ x: 1, y: 1 }])).toBe(0)
  })
})

describe('polygons', () => {
  test('signed area is positive counter-clockwise in (x, y)', () => {
    expect(signedArea(square(0, 0, 2))).toBe(4)
    expect(signedArea([...square(0, 0, 2)].reverse())).toBe(-4)
  })

  test('pointInPolygon', () => {
    expect(pointInPolygon({ x: 1, y: 1 }, square(0, 0, 2))).toBe(true)
    expect(pointInPolygon({ x: 3, y: 1 }, square(0, 0, 2))).toBe(false)
  })

  test('convexHull drops inner points and works for tiny inputs', () => {
    const hull = convexHull([...square(0, 0, 2), { x: 1, y: 1 }])
    expect(hull).toHaveLength(4)
    expect(convexHull([{ x: 0, y: 0 }])).toEqual([{ x: 0, y: 0 }])
  })

  test('convexOverlap: overlap counts, touching and near-touching do not', () => {
    expect(convexOverlap(square(0, 0, 2), square(1, 1, 2))).toBe(true)
    expect(convexOverlap(square(0, 0, 2), square(2, 0, 2))).toBe(false)
    expect(convexOverlap(square(0, 0, 2), square(1.995, 0, 2), 0.01)).toBe(false)
    expect(convexOverlap(square(0, 0, 2), square(5, 5, 1))).toBe(false)
    expect(convexOverlap([{ x: 0, y: 0 }], square(0, 0, 1))).toBe(false)
    const degenerate = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]
    expect(convexOverlap(degenerate, square(5, 5, 1))).toBe(false)
  })

  test('boundsOf', () => {
    expect(boundsOf([])).toBeNull()
    expect(boundsOf(square(1, 2, 3))).toEqual({ minX: 1, minY: 2, maxX: 4, maxY: 5 })
  })
})
