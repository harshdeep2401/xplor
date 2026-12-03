import { describe, expect, test } from 'vitest'
import { levelRooms, type Item, type Level } from '@xplor/home'
import {
  CLEARANCES,
  accessSpots,
  clearanceZones,
  layoutMetrics,
  openingZone,
  walkGrid,
  type PlacedPiece,
} from './layoutMetrics'

// A 5 × 4 m living room (x 0–5) beside a 3 × 4 m bedroom (x 5–8), walls 10 cm
// thick on the rooms' edges. A door between them (y = 2), a front door in the
// living room's south wall (x = 2.5), a window in its north wall (x 0.9–2.1,
// sill 0.9 m). Plan y grows southwards; an item turned 0 faces +y (south).
function level(items: Item[] = []): Level {
  return {
    id: 'L1',
    elevation: 0,
    wallHeight: 2.7,
    walls: [
      { id: 'n1', start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, thickness: 0.1 },
      { id: 'n2', start: { x: 5, y: 0 }, end: { x: 8, y: 0 }, thickness: 0.1 },
      { id: 'e', start: { x: 8, y: 0 }, end: { x: 8, y: 4 }, thickness: 0.1 },
      { id: 's2', start: { x: 8, y: 4 }, end: { x: 5, y: 4 }, thickness: 0.1 },
      { id: 's1', start: { x: 5, y: 4 }, end: { x: 0, y: 4 }, thickness: 0.1 },
      { id: 'w', start: { x: 0, y: 4 }, end: { x: 0, y: 0 }, thickness: 0.1 },
      { id: 'mid', start: { x: 5, y: 0 }, end: { x: 5, y: 4 }, thickness: 0.1 },
    ],
    openings: [
      { id: 'inner', type: 'door', wallId: 'mid', offset: 0.5, width: 0.9, height: 2.1 },
      { id: 'front', type: 'door', wallId: 's1', offset: 0.5, width: 0.9, height: 2.1 },
      {
        id: 'win',
        type: 'window',
        wallId: 'n1',
        offset: 0.3,
        width: 1.2,
        height: 1.2,
        sillHeight: 0.9,
      },
    ],
    labels: [
      { id: 'l1', position: { x: 2.5, y: 2 }, text: 'Living room' },
      { id: 'l2', position: { x: 6.5, y: 2 }, text: 'Bedroom' },
    ],
    items,
    lights: [],
  }
}

const item = (
  id: string,
  [x, y]: [number, number],
  [w, h, d]: [number, number, number],
  turn = 0,
  elevation = 0,
): Item => ({
  id,
  name: id,
  kind: 'model',
  source: `/models/${id}.glb`,
  baseSize: { x: w, y: h, z: d },
  position: { x, y, elevation },
  rotation: { x: 0, y: turn, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})

// A sensible layout: sofa under the window facing a TV stand across the room,
// a bed with its head on the bedroom's north wall and a nightstand beside it.
const sofa = item('sofa', [1.2, 0.5], [2, 0.95, 0.9])
const tvStand = item('tvStand', [1.2, 3.7], [1.5, 0.5, 0.4], Math.PI)
const bed = item('bed', [6.5, 1.06], [1.6, 0.5, 2])
const nightstand = item('nightstand', [7.55, 0.3], [0.4, 0.5, 0.4])

function measure(items: Item[], roles: Record<string, string>) {
  const before = level()
  const after = level(items)
  const rooms = levelRooms(before)
  const living = rooms.find((r) => r.type === 'living')!
  const bedroom = rooms.find((r) => r.type === 'bedroom')!
  const pieces: PlacedPiece[] = items.map((i) => ({
    itemId: i.id,
    role: roles[i.id] ?? i.id,
    roomId: (i.position.x < 5 ? living : bedroom).id,
  }))
  return layoutMetrics(before, after, rooms, pieces)
}

describe('layoutMetrics', () => {
  test('a sensible layout breaks no rule', () => {
    const m = measure([sofa, tvStand, bed, nightstand], {})
    expect(m).toMatchObject({
      rooms: 2,
      roomsComplete: 2,
      essentialsWanted: 2,
      essentialsMet: 2,
      pieces: 4,
      conflicts: 0,
      doors: 2,
      blockedDoors: 0,
      windows: 1,
      // The sofa's back (0.95 m) is under 0.1 m over the 0.9 m sill.
      blockedWindows: 0,
      clearanceChecks: 2,
      clearanceMisses: 0,
      // The front door leads outside, which isn't walked (only the rooms are).
      passableDoors: 1,
      doorsCut: 0,
      facingPairs: 1,
      facingOk: 1,
    })
    expect(m.accessChecks).toBe(2)
    expect(m.unreachable).toBe(0)
  })

  test('a wardrobe in the bedroom doorway blocks the door and cuts the bedroom off', () => {
    // Its long side across the doorway, facing into the bedroom (+x).
    const wardrobe = item('wardrobe', [5.4, 2], [1, 2, 0.6], Math.PI / 2)
    const m = measure([sofa, bed, wardrobe], {})
    expect(m.blockedDoors).toBe(1)
    expect(m.doorsCut).toBe(1)
    // The bed and the wardrobe are cut off from the main floor (the living room).
    expect(m.accessChecks).toBe(3)
    expect(m.unreachable).toBe(2)
    expect(m.problems).toEqual([
      { itemId: 'wardrobe', role: 'wardrobe', kind: 'door' },
      // Its doors open onto the bed.
      { itemId: 'wardrobe', role: 'wardrobe', kind: 'clearance' },
      { itemId: 'bed', role: 'bed', kind: 'unreachable' },
      { itemId: 'wardrobe', role: 'wardrobe', kind: 'unreachable' },
    ])
  })

  test('a tall piece in front of a window blocks it; a piece facing a wall misses its clearance', () => {
    const bookcase = item('bookcase', [1.5, 0.21], [0.8, 2, 0.3])
    const wardrobe = item('wardrobe', [3.8, 3.6], [1, 2, 0.6])
    const m = measure([bookcase, wardrobe], {})
    expect(m.blockedWindows).toBe(1)
    expect(m.problems).toContainEqual({ itemId: 'bookcase', role: 'bookcase', kind: 'window' })
    expect(m.problems).toContainEqual({ itemId: 'wardrobe', role: 'wardrobe', kind: 'clearance' })
    expect(m.clearanceChecks).toBe(2)
    expect(m.clearanceMisses).toBe(1)
    // A living room without a sofa, a bedroom without a bed.
    expect(m.roomsComplete).toBe(0)
    expect(m.essentialsMet).toBe(0)
  })

  test('counts conflicts and a sofa and TV that look away from each other', () => {
    const turned = item('tvStand', [1.2, 3.7], [1.5, 0.5, 0.4], 0)
    const stool = item('stool', [1.2, 0.6], [0.4, 0.4, 0.4])
    const m = measure([sofa, turned, stool], {})
    expect(m.conflicts).toBeGreaterThan(0)
    expect(m.facingPairs).toBe(1)
    expect(m.facingOk).toBe(0)
  })

  test('a lamp on a nightstand does not take the bed side; a stranger does', () => {
    const lamp = item('lamp', [7.55, 0.3], [0.2, 0.3, 0.2], 0, 0.5)
    const boxes = [
      item('box1', [7.55, 1.4], [0.4, 0.6, 0.4]),
      item('box2', [5.45, 1.4], [0.4, 0.6, 0.4]),
    ]
    expect(measure([bed, nightstand, lamp], { lamp: 'tableLamp' }).clearanceMisses).toBe(0)
    expect(measure([bed, ...boxes], {}).clearanceMisses).toBe(1)
  })
})

describe('zones and spots', () => {
  test('front and back zones and access spots follow the piece', () => {
    const chair = item('chair', [2, 2], [0.5, 0.9, 0.5])
    const [back] = clearanceZones(chair, CLEARANCES.diningChair)
    expect(Math.min(...back.map((p) => p.y))).toBeCloseTo(1.35)
    const spots = accessSpots(chair, 'diningChair')
    expect(spots).toHaveLength(3)
    expect(spots[0].y).toBeCloseTo(2 - 0.25 - 0.3)
    expect(accessSpots(chair, 'plant')).toEqual([])
  })

  test('no zone for an opening on a curved or missing wall', () => {
    const l = level()
    const curved: Level = { ...l, walls: l.walls.map((w) => ({ ...w, curvature: 0.5 })) }
    expect(openingZone(curved, 'win', 0.3)).toBeNull()
    expect(openingZone(l, 'nope', 0.3)).toBeNull()
    expect(openingZone(l, 'win', 0.3)).toHaveLength(4)
  })

  test('no walking grid without rooms', () => {
    expect(walkGrid(level(), [])).toBeNull()
  })
})
