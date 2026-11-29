// Rooms, derived from the walls (never stored). Pure and deterministic.
// Ported from the server converter (detectRooms + roomSemantics), on plan
// coordinates in metres.
import { pointInPolygon, signedArea, type Polygon } from './geometry'
import type { Label, Point, RoomType, Wall } from './types'

export interface DetectedRoom {
  polygon: Polygon
  area: number
}

const EPS = 1e-6
const QUANT = 1000 // vertices closer than 1 mm are the same vertex

// Bounded faces of the wall graph (planar face traversal):
//   1. merge coincident endpoints into shared vertices;
//   2. at each vertex, sort neighbours by angle;
//   3. walk half-edges, taking the next neighbour clockwise from the reverse
//      edge. Bounded faces come out with positive signed area, the outer face
//      negative, dangling walls zero. Keep the positive ones.
// Walls must share exact endpoints to close a room (imports are welded first).
// Curved walls count by their chord.
export function detectRooms(walls: Pick<Wall, 'start' | 'end'>[]): DetectedRoom[] {
  if (walls.length < 3) return []

  const verts: Point[] = []
  const idOf = new Map<string, number>()
  const vid = (p: Point): number => {
    const key = `${Math.round(p.x * QUANT)}:${Math.round(p.y * QUANT)}`
    let i = idOf.get(key)
    if (i === undefined) {
      i = verts.length
      verts.push({ x: p.x, y: p.y })
      idOf.set(key, i)
    }
    return i
  }

  const adj = new Map<number, Set<number>>()
  const link = (a: number, b: number): void => {
    if (a === b) return
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a)!.add(b)
    adj.get(b)!.add(a)
  }
  for (const w of walls) link(vid(w.start), vid(w.end))

  const angle = (from: number, to: number): number =>
    Math.atan2(verts[to].y - verts[from].y, verts[to].x - verts[from].x)
  const sorted = new Map<number, number[]>()
  for (const [v, set] of adj)
    sorted.set(
      v,
      [...set].sort((a, b) => angle(v, a) - angle(v, b)),
    )

  const visited = new Set<string>()
  const key = (a: number, b: number): string => `${a}>${b}`
  const rooms: DetectedRoom[] = []
  for (const [v0, set] of adj) {
    for (const u0 of set) {
      if (visited.has(key(v0, u0))) continue
      const face: number[] = []
      let a = v0
      let b = u0
      while (!visited.has(key(a, b))) {
        visited.add(key(a, b))
        face.push(a)
        const nbrs = sorted.get(b)!
        const next = nbrs[(nbrs.indexOf(a) - 1 + nbrs.length) % nbrs.length]
        a = b
        b = next
      }
      if (face.length < 3) continue
      const polygon = face.map((i) => verts[i])
      const area = signedArea(polygon)
      if (area > EPS) rooms.push({ polygon, area })
    }
  }
  return rooms
}

// Checked in order; the first kind with a matching word wins ("Master Bath" is
// a bathroom). Words match at their start, so "Bedroom2" and "Hallway" match.
const NAME_KEYWORDS: [RoomType, RegExp][] = [
  ['bathroom', /\b(bath|wc|toilet|restroom|shower|washroom|lavatory|powder)/],
  ['bedroom', /\b(bed|master|nursery|guest room|kids room)/],
  ['kitchen', /\b(kitchen|cook|pantry)/],
  ['living', /\b(living|lounge|family|sitting|drawing|den\b|tv\b)/],
  ['dining', /\b(dining|dinner)/],
  ['office', /\b(office|study|work|library)/],
  ['hallway', /\b(hall|corridor|entry|entrance|foyer|lobby|passage|vestibule|landing)/],
]

export function roomTypeFromName(name: string): RoomType | null {
  const text = name.toLowerCase()
  for (const [type, re] of NAME_KEYWORDS) if (re.test(text)) return type
  return null
}

// A guess for an unnamed room from its size (m²) and shape: long and thin is a
// corridor; otherwise small = bathroom, medium = bedroom, large = living room.
export function roomTypeFromShape(polygon: Polygon, area: number): RoomType {
  const xs = polygon.map((p) => p.x)
  const ys = polygon.map((p) => p.y)
  const w = Math.max(...xs) - Math.min(...xs)
  const h = Math.max(...ys) - Math.min(...ys)
  const long = Math.max(w, h)
  const short = Math.min(w, h)
  if (short > 0 && long / short >= 3 && short <= 1.8) return 'hallway'
  if (area < 2.5) return 'other'
  if (area <= 6) return 'bathroom'
  if (area <= 16) return 'bedroom'
  return 'living'
}

// A room's name is the first label (in document order) inside it; its type
// comes from that name, else from its size and shape.
export function describeRoom(
  polygon: Polygon,
  area: number,
  labels: Pick<Label, 'position' | 'text'>[],
): { name?: string; type: RoomType } {
  const label = labels.find((l) => l.text.trim() && pointInPolygon(l.position, polygon))
  const name = label?.text.trim()
  const type = (name && roomTypeFromName(name)) || roomTypeFromShape(polygon, area)
  return name ? { name, type } : { type }
}
