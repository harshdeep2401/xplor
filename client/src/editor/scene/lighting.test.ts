import { describe, expect, test } from 'vitest'
import type { EditingArea } from '@xplor/home'
import { QUALITY, environmentIntensity, isRenderQuality, sunRig } from './lighting'

const area: EditingArea = { centre: { x: 4, y: 3 }, width: 8, length: 6, height: 2.7 }

describe('sunRig', () => {
  const rig = sunRig(area, { x: 5, y: 10, z: 5 }, { x: 0, y: 0, z: 0 })

  test('aims at the middle of the home, from the sun direction', () => {
    expect(rig.target).toEqual([4, 1.35, 3])
    const d = rig.position.map((v, i) => v - rig.target[i])
    const len = Math.hypot(d[0], d[1], d[2])
    // Same direction as (5, 10, 5).
    expect(d[0] / len).toBeCloseTo(5 / Math.hypot(5, 10, 5))
    expect(d[1] / len).toBeCloseTo(10 / Math.hypot(5, 10, 5))
    expect(d[2] / len).toBeCloseTo(d[0] / len)
  })

  test('its shadow covers the whole area, height included, and a margin', () => {
    const radius = Math.hypot(8, 6, 2.7) / 2 + 1
    expect(rig.shadow.right).toBeCloseTo(radius)
    expect(rig.shadow.left).toBeCloseTo(-radius)
    expect(rig.shadow.top).toBeCloseTo(radius)
    expect(rig.shadow.bottom).toBeCloseTo(-radius)
    const distance = Math.hypot(...rig.position.map((v, i) => v - rig.target[i]))
    expect(rig.shadow.near).toBeLessThanOrEqual(distance - radius + 1e-9)
    expect(rig.shadow.far).toBeGreaterThanOrEqual(distance + radius - 1e-9)
  })

  test('a sun with no direction still gives a usable rig', () => {
    const flat = sunRig(area, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })
    expect(flat.position.every(Number.isFinite)).toBe(true)
    expect(flat.shadow.near).toBeGreaterThan(0)
  })
})

test('the document ambient scales the environment; the default gives 0.4', () => {
  expect(environmentIntensity(0.6)).toBeCloseTo(0.4)
  expect(environmentIntensity(0.3)).toBeCloseTo(0.2)
  expect(environmentIntensity(-1)).toBe(0)
})

test('quality presets: low drops AO and light shadows', () => {
  expect(QUALITY.high.ao).toBe(true)
  expect(QUALITY.low).toMatchObject({ ao: false, lightShadows: false, dpr: [1, 1] })
  expect(QUALITY.low.sunShadowMap).toBeLessThan(QUALITY.high.sunShadowMap)
  expect(isRenderQuality('low')).toBe(true)
  expect(isRenderQuality('ultra')).toBe(false)
})
