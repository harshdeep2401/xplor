import { describe, expect, it } from 'vitest'
import { THUMBNAIL, thumbnailCamera } from './thumbnailView'

const dist = (a: { x: number; y: number; z: number }, b: typeof a) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

describe('thumbnailCamera', () => {
  const min = { x: -1, y: 0, z: -0.4 }
  const max = { x: 1, y: 0.8, z: 0.4 }

  it('aims at the middle of the box', () => {
    expect(thumbnailCamera(min, max).target).toEqual({ x: 0, y: 0.4, z: 0 })
  })

  it('looks from the front, turned toward +x and from above', () => {
    const { position, target } = thumbnailCamera(min, max)
    expect(position.z).toBeGreaterThan(target.z)
    expect(position.x).toBeGreaterThan(target.x)
    expect(position.y).toBeGreaterThan(target.y)
    const flat = Math.hypot(position.x - target.x, position.z - target.z)
    const elevation = (Math.atan2(position.y - target.y, flat) * 180) / Math.PI
    expect(elevation).toBeCloseTo(THUMBNAIL.elevation, 6)
    const azimuth = (Math.atan2(position.x - target.x, position.z - target.z) * 180) / Math.PI
    expect(azimuth).toBeCloseTo(THUMBNAIL.azimuth, 6)
  })

  it('fits the bounding sphere in the view, whatever the size', () => {
    for (const k of [0.1, 1, 5]) {
      const lo = { x: min.x * k, y: 0, z: min.z * k }
      const hi = { x: max.x * k, y: max.y * k, z: max.z * k }
      const cam = thumbnailCamera(lo, hi)
      const radius = Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) / 2
      const halfFov = ((THUMBNAIL.fov / 2) * Math.PI) / 180
      // The sphere's apparent half-angle equals the view's, with the margin.
      const seen = Math.asin(radius / dist(cam.position, cam.target))
      expect(seen).toBeCloseTo(Math.asin(Math.sin(halfFov) / THUMBNAIL.margin), 6)
      // Near and far planes hold the whole sphere.
      expect(cam.near).toBeLessThan(dist(cam.position, cam.target) - radius)
      expect(cam.far).toBeGreaterThan(dist(cam.position, cam.target) + radius)
      expect(cam.near).toBeGreaterThan(0)
    }
  })

  it('copes with an empty box', () => {
    const o = { x: 0, y: 0, z: 0 }
    const cam = thumbnailCamera(o, o)
    expect(Number.isFinite(cam.position.x + cam.position.y + cam.position.z)).toBe(true)
    expect(cam.near).toBeGreaterThan(0)
  })
})
