// The camera every catalog thumbnail is taken from (P5.2), so the library's
// pictures match: the same angle for every item, framed to its size. Pure;
// the page that renders is thumbnailPage.ts.

export interface Vec3 {
  x: number
  y: number
  z: number
}

export const THUMBNAIL = {
  // Pixels per side of the stored picture; rendered at `supersample` × that
  // and scaled down (smooth edges).
  size: 256,
  supersample: 2,
  fov: 30,
  // From the front (+z), turned this far toward +x, and this far above the
  // horizon, in degrees.
  azimuth: 35,
  elevation: 24,
  // Room around the item's bounding sphere.
  margin: 1.02,
} as const

export interface ThumbnailCamera {
  position: Vec3
  target: Vec3
  near: number
  far: number
}

// Aim at the middle of the box (min..max) from the fixed angle, far enough
// back that its bounding sphere fits the view.
export function thumbnailCamera(min: Vec3, max: Vec3, view = THUMBNAIL): ThumbnailCamera {
  const target = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 }
  const radius = Math.max(1e-3, Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2)
  const halfFov = ((view.fov / 2) * Math.PI) / 180
  const distance = (radius * view.margin) / Math.sin(halfFov)
  const az = (view.azimuth * Math.PI) / 180
  const el = (view.elevation * Math.PI) / 180
  return {
    position: {
      x: target.x + distance * Math.cos(el) * Math.sin(az),
      y: target.y + distance * Math.sin(el),
      z: target.z + distance * Math.cos(el) * Math.cos(az),
    },
    target,
    near: Math.max(0.01, distance - radius * 2),
    far: distance + radius * 2,
  }
}
