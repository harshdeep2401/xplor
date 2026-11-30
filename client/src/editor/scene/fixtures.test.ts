import { describe, expect, test } from 'vitest'
import { doorLeafLocal } from '@xplor/home'
import { FRAME_WIDTH, fixtureBoxes, type FixtureBox } from './fixtures'

const extent = (b: FixtureBox, axis: 0 | 1 | 2) =>
  [b.at[axis] - b.size[axis] / 2, b.at[axis] + b.size[axis] / 2] as const

describe('fixtureBoxes: windows', () => {
  const window = { type: 'window' as const, center: 0.5, width: 1.2, height: 1.4, sillHeight: 0.9 }
  const boxes = fixtureBoxes(window, 4, 0.25)

  test('a frame around one pane that fills the opening exactly', () => {
    expect(boxes.filter((b) => b.part === 'frame')).toHaveLength(4)
    const all = boxes.map((b) => [extent(b, 0), extent(b, 1)])
    const minU = Math.min(...all.map(([u]) => u[0]))
    const maxU = Math.max(...all.map(([u]) => u[1]))
    const minY = Math.min(...all.map(([, y]) => y[0]))
    const maxY = Math.max(...all.map(([, y]) => y[1]))
    expect([minU, maxU, minY, maxY].map((v) => +v.toFixed(6))).toEqual([1.4, 2.6, 0.9, 2.3])
    const [glass] = boxes.filter((b) => b.part === 'glass')
    expect(glass.size[0]).toBeCloseTo(1.2 - 2 * FRAME_WIDTH)
    expect(glass.at[2]).toBe(0)
  })

  test('a wide window gets a middle post; a thin wall a shallower frame', () => {
    expect(
      fixtureBoxes({ ...window, width: 2 }, 4, 0.25).filter((b) => b.part === 'frame'),
    ).toHaveLength(5)
    const thin = fixtureBoxes(window, 4, 0.05)
    expect(Math.max(...thin.map((b) => b.size[2]))).toBe(0.05)
  })
})

describe('fixtureBoxes: doors', () => {
  const door = { type: 'door' as const, center: 0.5, width: 0.9, height: 2.1 }
  const boxes = fixtureBoxes(door, 3, 0.12)

  test('casing around the opening, through the wall and a little proud', () => {
    const frames = boxes.filter((b) => b.part === 'frame')
    expect(frames).toHaveLength(3)
    for (const f of frames) expect(f.size[2]).toBeCloseTo(0.14)
    const head = frames.find((f) => f.size[1] === FRAME_WIDTH)!
    expect(extent(head, 1)[1]).toBeCloseTo(2.1)
  })

  test('the leaf is open at 90°, hinged on the start side, out on the right (-z)', () => {
    const [leaf] = boxes.filter((b) => b.part === 'leaf')
    // Hinged just inside the casing at the start-side edge (u = 1.05).
    expect(extent(leaf, 0)[0]).toBeCloseTo(1.05 + FRAME_WIDTH)
    // Standing out from the right face (z = -0.06) by its width.
    expect(extent(leaf, 2)[1]).toBeCloseTo(-0.06)
    expect(leaf.size[2]).toBeCloseTo(0.9 - 2 * FRAME_WIDTH)
    expect(extent(leaf, 1)).toEqual([0, 2.1 - FRAME_WIDTH])
  })

  test('the leaf is the one walking collides with (@xplor/home doorLeafLocal)', () => {
    const [leaf] = boxes.filter((b) => b.part === 'leaf')
    const rule = doorLeafLocal(1.5, 0.9, 2.1, 0.12)!
    expect(extent(leaf, 0).map((v) => +v.toFixed(6))).toEqual(rule.u.map((v) => +v.toFixed(6)))
    expect(extent(leaf, 2).map((v) => +v.toFixed(6))).toEqual(rule.across.map((v) => +v.toFixed(6)))
    expect(extent(leaf, 1)[1]).toBeCloseTo(rule.height)
  })

  test('a handle on each face of the leaf, near its free edge', () => {
    const handles = boxes.filter((b) => b.part === 'handle')
    const [leaf] = boxes.filter((b) => b.part === 'leaf')
    expect(handles).toHaveLength(2)
    expect(handles[0].at[0]).toBeLessThan(leaf.at[0])
    expect(handles[1].at[0]).toBeGreaterThan(leaf.at[0])
    expect(handles[0].at[2]).toBeLessThan(leaf.at[2])
  })
})

test('an opening too small for its frame, or on an empty wall, has no parts', () => {
  expect(fixtureBoxes({ type: 'door', center: 0.5, width: 0.08, height: 2 }, 3, 0.1)).toEqual([])
  expect(fixtureBoxes({ type: 'window', center: 0.5, width: 1, height: 1 }, 0, 0.1)).toEqual([])
})
