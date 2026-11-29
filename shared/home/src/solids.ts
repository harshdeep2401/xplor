// What takes up space: items as rotated boxes, walls as slabs with their door
// and window gaps cut out. Used for collisions and for the plan footprints the
// 2D view draws. Pure.
import { convexHull, pathLength, wallPath, type Polygon } from './geometry'
import type { Item, Level, Opening, Point, Wall } from './types'

// Closer than this doesn't count as touching: a chair pushed against a wall, or
// a TV standing on its stand, is fine. (Same values as the 3D editor today.)
export const TOUCH_TOLERANCE = 0.01
// Rugs and mats lie under furniture and never collide.
export const FLAT_HEIGHT = 0.05

export interface Solid {
  footprint: Polygon // convex, on the plan
  bottom: number // metres above the level's floor
  top: number
}

// The 8 corners of an item's box in world coordinates, as (plan point, height).
// The model is fitted to baseSize with its bottom-centre at the origin, then
// scaled, rotated (Euler XYZ, the three.js default) and placed.
export function itemCorners(item: Item): { at: Point; height: number }[] {
  const sx = item.baseSize.x * item.scale.x
  const sy = item.baseSize.y * item.scale.y
  const sz = item.baseSize.z * item.scale.z
  const { x: rx, y: ry, z: rz } = item.rotation
  const [cx, snx] = [Math.cos(rx), Math.sin(rx)]
  const [cy, sny] = [Math.cos(ry), Math.sin(ry)]
  const [cz, snz] = [Math.cos(rz), Math.sin(rz)]
  const corners: { at: Point; height: number }[] = []
  for (const lx of [-sx / 2, sx / 2]) {
    for (const ly of [0, sy]) {
      for (const lz of [-sz / 2, sz / 2]) {
        // v' = Rx · Ry · Rz · v
        const x1 = lx * cz - ly * snz
        const y1 = lx * snz + ly * cz
        const z1 = lz
        const x2 = x1 * cy + z1 * sny
        const y2 = y1
        const z2 = -x1 * sny + z1 * cy
        const x3 = x2
        const y3 = y2 * cx - z2 * snx
        const z3 = y2 * snx + z2 * cx
        corners.push({
          at: { x: item.position.x + x3, y: item.position.y + z3 },
          height: item.position.elevation + y3,
        })
      }
    }
  }
  return corners
}

export function itemSolid(item: Item): Solid {
  const corners = itemCorners(item)
  const heights = corners.map((c) => c.height)
  return {
    footprint: convexHull(corners.map((c) => c.at)),
    bottom: Math.min(...heights),
    top: Math.max(...heights),
  }
}

// Flat things (rugs) don't block anything.
export const isSolidItem = (solid: Solid): boolean => solid.top - solid.bottom >= FLAT_HEIGHT

// Points of `path` between distances `from` and `to` (metres along it).
function subPath(path: Point[], from: number, to: number): Point[] {
  const out: Point[] = []
  let walked = 0
  const at = (a: Point, b: Point, seg: number, d: number): Point => {
    const k = seg === 0 ? 0 : (d - walked) / seg
    return { x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y) }
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    const end = walked + seg
    if (end >= from && walked <= to) {
      if (out.length === 0) out.push(at(a, b, seg, Math.max(from, walked)))
      out.push(at(a, b, seg, Math.min(to, end)))
    }
    walked = end
  }
  return out
}

// One convex quad per segment of a polyline thickened to `thickness`.
export function thicken(path: Point[], thickness: number): Polygon[] {
  const half = thickness / 2
  const quads: Polygon[] = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len === 0) continue
    const nx = (-(b.y - a.y) / len) * half
    const ny = ((b.x - a.x) / len) * half
    quads.push([
      { x: a.x + nx, y: a.y + ny },
      { x: b.x + nx, y: b.y + ny },
      { x: b.x - nx, y: b.y - ny },
      { x: a.x - nx, y: a.y - ny },
    ])
  }
  return quads
}

export const wallHeightOf = (wall: Wall, level: Pick<Level, 'wallHeight'>): number =>
  wall.height ?? level.wallHeight

// A wall as solid pieces: full height between its openings, and below a
// window's sill and above every opening's head where those parts exist.
export function wallSolids(wall: Wall, openings: Opening[], height: number): Solid[] {
  const path = wallPath(wall)
  const length = pathLength(path)
  const solids: Solid[] = []
  const add = (from: number, to: number, bottom: number, top: number) => {
    if (to - from <= 1e-9 || top - bottom <= 1e-9) return
    for (const footprint of thicken(subPath(path, from, to), wall.thickness)) {
      solids.push({ footprint, bottom, top })
    }
  }
  const gaps = openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => {
      const centre = o.offset * length
      return {
        from: Math.max(0, centre - o.width / 2),
        to: Math.min(length, centre + o.width / 2),
        sill: o.sillHeight ?? 0,
        head: (o.sillHeight ?? 0) + o.height,
      }
    })
    .sort((a, b) => a.from - b.from)
  let cursor = 0
  for (const gap of gaps) {
    add(cursor, gap.from, 0, height)
    add(gap.from, gap.to, 0, Math.min(gap.sill, height))
    add(gap.from, gap.to, Math.max(gap.head, 0), height)
    cursor = Math.max(cursor, gap.to)
  }
  add(cursor, length, 0, height)
  return solids
}
