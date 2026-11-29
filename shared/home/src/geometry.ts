// Plan geometry in metres. Pure and deterministic.
import type { Point, Wall } from './types'

export type Polygon = Point[]

// Position (0..1, clamped) of P projected onto the segment S->E. 0 = S, 1 = E.
export function projectParam(p: Point, s: Point, e: Point): number {
  const dx = e.x - s.x
  const dy = e.y - s.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return 0
  const t = ((p.x - s.x) * dx + (p.y - s.y) * dy) / len2
  return Math.min(1, Math.max(0, t))
}

export function distanceToSegment(p: Point, s: Point, e: Point): number {
  const t = projectParam(p, s, e)
  return Math.hypot(p.x - (s.x + t * (e.x - s.x)), p.y - (s.y + t * (e.y - s.y)))
}

// A curved wall is a quadratic Bezier whose control point sits `curvature`
// metres off the middle of the chord, to the left of start->end.
function controlPoint(w: Wall): Point {
  const mx = (w.start.x + w.end.x) / 2
  const my = (w.start.y + w.end.y) / 2
  const dx = w.end.x - w.start.x
  const dy = w.end.y - w.start.y
  const len = Math.hypot(dx, dy) || 1
  const c = w.curvature ?? 0
  return { x: mx + (-dy / len) * c, y: my + (dx / len) * c }
}

const CURVE_SEGMENTS = 16

// The wall's centre line as a polyline (2 points when straight).
export function wallPath(w: Wall): Point[] {
  if (!w.curvature) return [w.start, w.end]
  const c = controlPoint(w)
  const points: Point[] = []
  for (let i = 0; i <= CURVE_SEGMENTS; i++) {
    const t = i / CURVE_SEGMENTS
    const a = (1 - t) * (1 - t)
    const b = 2 * (1 - t) * t
    const d = t * t
    points.push({
      x: a * w.start.x + b * c.x + d * w.end.x,
      y: a * w.start.y + b * c.y + d * w.end.y,
    })
  }
  return points
}

export function pathLength(path: Point[]): number {
  let total = 0
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
  }
  return total
}

export const wallLength = (w: Wall): number => pathLength(wallPath(w))

// The point a fraction `t` (0..1) of the way along the wall, by length.
export function pointAlongWall(w: Wall, t: number): Point {
  const path = wallPath(w)
  let left = Math.min(1, Math.max(0, t)) * pathLength(path)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (left <= seg || i === path.length - 1) {
      const k = seg === 0 ? 0 : Math.min(1, left / seg)
      return { x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y) }
    }
    left -= seg
  }
  return path[0]
}

// Where a point lands along the wall (0..1 by length) and how far off it is.
export function locateOnWall(w: Wall, p: Point): { offset: number; distance: number } {
  const path = wallPath(w)
  const total = pathLength(path) || 1
  let best = { offset: 0, distance: Infinity }
  let walked = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    const t = projectParam(p, a, b)
    const distance = distanceToSegment(p, a, b)
    if (distance < best.distance) best = { offset: (walked + seg * t) / total, distance }
    walked += seg
  }
  return best
}

// Signed area; positive when the vertices run counter-clockwise in (x, y).
export function signedArea(poly: Polygon): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    s += a.x * b.y - b.x * a.y
  }
  return s / 2
}

// Ray casting. A point exactly on an edge may land either way.
export function pointInPolygon(p: Point, poly: Polygon): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

// Convex hull (monotone chain), counter-clockwise, no repeated points.
export function convexHull(points: Point[]): Polygon {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (pts.length <= 2) return pts
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Point[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Point[] = []
  for (const p of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

// Do two convex polygons overlap by more than `tolerance` metres? (Separating
// axis test.) Touching, or overlapping by less than the tolerance, is not
// overlapping: a chair pushed against a wall is fine.
export function convexOverlap(a: Polygon, b: Polygon, tolerance = 0): boolean {
  if (a.length < 3 || b.length < 3) return false
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      const q = poly[(i + 1) % poly.length]
      const len = Math.hypot(q.x - p.x, q.y - p.y)
      if (len === 0) continue
      const ax = -(q.y - p.y) / len
      const ay = (q.x - p.x) / len
      const project = (pts: Polygon) => {
        let min = Infinity
        let max = -Infinity
        for (const v of pts) {
          const d = v.x * ax + v.y * ay
          min = Math.min(min, d)
          max = Math.max(max, d)
        }
        return { min, max }
      }
      const pa = project(a)
      const pb = project(b)
      if (Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min) <= tolerance) return false
    }
  }
  return true
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function boundsOf(points: Point[]): Bounds | null {
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { minX, minY, maxX, maxY }
}
