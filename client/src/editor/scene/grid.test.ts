import { describe, expect, test } from 'vitest'
import { createRectGridCenterLinesGeometry, createRectGridGeometry } from './grid'

const lineCount = (g: ReturnType<typeof createRectGridGeometry>) =>
  g.getAttribute('position').count / 2

describe('createRectGridGeometry', () => {
  test('a 4 × 2 m grid with 1 m cells has 3 + 5 lines', () => {
    expect(lineCount(createRectGridGeometry(4, 2))).toBe(3 + 5)
  })

  test('adds a closing line on the far edge when the size is not a multiple of the step', () => {
    // 2.5 m: lines at -1.25, -0.25, 0.75 and the closing one at 1.25.
    const g = createRectGridGeometry(2.5, 2.5)
    expect(lineCount(g)).toBe(4 + 4)
    const pos = g.getAttribute('position')
    const xs = Array.from({ length: pos.count }, (_, i) => pos.getX(i))
    expect(Math.max(...xs)).toBeCloseTo(1.25)
    expect(Math.min(...xs)).toBeCloseTo(-1.25)
  })

  test('a tiny step is clamped, so the grid stays finite', () => {
    expect(lineCount(createRectGridGeometry(1, 1, 0))).toBe(11 + 11)
  })

  test('everything lies in the y = 0 plane', () => {
    const pos = createRectGridGeometry(3, 3).getAttribute('position')
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBe(0)
  })
})

describe('createRectGridCenterLinesGeometry', () => {
  test('is the X axis and the Z axis through the centre', () => {
    const pos = createRectGridCenterLinesGeometry(10, 6).getAttribute('position')
    expect(pos.count).toBe(4)
    expect([pos.getX(0), pos.getX(1)]).toEqual([-5, 5])
    expect([pos.getZ(2), pos.getZ(3)]).toEqual([-3, 3])
  })
})
