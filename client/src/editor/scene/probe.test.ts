import { describe, expect, test } from 'vitest'
import { orbitView, renderStats, routeSeconds, routeView, summarizeFrames } from './probe'

describe('orbitView', () => {
  const path = { target: [4, 0, 3] as [number, number, number], radius: 10, height: 6, seconds: 8 }

  test('starts on the +x side and goes round once in `seconds`', () => {
    expect(orbitView(path, 0)).toEqual({ position: [14, 6, 3], target: [4, 0, 3] })
    const quarter = orbitView(path, 2000).position
    expect(quarter[0]).toBeCloseTo(4)
    expect(quarter[2]).toBeCloseTo(13)
    const full = orbitView(path, 8000).position
    expect(full[0]).toBeCloseTo(14)
    expect(full[2]).toBeCloseTo(3)
  })
})

describe('summarizeFrames', () => {
  test('frame rate, median, slow frames', () => {
    const times = [...Array(18).fill(10), 20, 50]
    expect(summarizeFrames(times)).toEqual({
      frames: 20,
      fps: 80,
      medianMs: 10,
      p95Ms: 20,
      maxMs: 50,
    })
  })

  test('ignores junk and copes with nothing', () => {
    expect(summarizeFrames([NaN, 0, -1])).toEqual({
      frames: 0,
      fps: 0,
      medianMs: 0,
      p95Ms: 0,
      maxMs: 0,
    })
    expect(summarizeFrames([16, Infinity]).frames).toBe(1)
  })
})

test('renderStats reads the renderer counters', () => {
  const info = {
    render: { calls: 120, triangles: 50_000, points: 0, lines: 40 },
    memory: { geometries: 80, textures: 12 },
    programs: [{}, {}, {}],
  }
  expect(renderStats(info)).toEqual({
    drawCalls: 120,
    triangles: 50_000,
    lines: 40,
    geometries: 80,
    textures: 12,
    programs: 3,
  })
  expect(renderStats({ ...info, programs: null }).programs).toBe(0)
})

describe('routeView', () => {
  const route = {
    points: [
      [0, 0],
      [2, 0],
      [2, 0],
      [2, 3],
    ] as [number, number][],
    eye: 1.6,
    speed: 2,
  }

  test('walks the points at its speed, at eye height, looking the way it goes', () => {
    expect(routeSeconds(route)).toBeCloseTo(2.5)
    expect(routeView(route, 0)).toEqual({ position: [0, 1.6, 0], target: [1, 1.6, 0] })
    expect(routeView(route, 500)).toEqual({ position: [1, 1.6, 0], target: [2, 1.6, 0] })
    const turned = routeView(route, 1500)
    expect(turned.position).toEqual([2, 1.6, 1])
    expect(turned.target).toEqual([2, 1.6, 2])
  })

  test('stays at the last point at the end; a route without length stands still', () => {
    expect(routeView(route, 10_000).position).toEqual([2, 1.6, 3])
    expect(routeView(route, -5).position).toEqual([0, 1.6, 0])
    const still = { points: [[4, 5]] as [number, number][], eye: 1.6, speed: 1 }
    expect(routeSeconds(still)).toBe(0)
    expect(routeSeconds({ ...route, speed: 0 })).toBe(0)
    expect(routeView(still, 100)).toEqual({ position: [4, 1.6, 5], target: [5, 1.6, 5] })
    expect(routeView({ ...still, points: [] }, 0).position).toEqual([0, 1.6, 0])
  })
})
