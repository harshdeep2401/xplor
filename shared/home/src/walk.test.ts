import { describe, expect, test } from 'vitest'
import { levelRooms } from './describe'
import { room4x3, sofa, wall, home } from './fixtures/home'
import type { Level, Opening, Point, Wall } from './types'
import {
  BODY_RADIUS,
  isFreeSpot,
  moveWalker,
  roomAt,
  walkObstacles,
  walkStart,
  type WalkerPose,
} from './walk'

const level = (extra: Partial<Level> = {}): Level => home(extra).levels[0]

const walkTo = (lv: Level, from: Point, to: Point): Point =>
  moveWalker(walkObstacles(lv), from, { x: to.x - from.x, y: to.y - from.y })

const thick = (w: Wall, thickness: number): Wall => ({ ...w, thickness })

// The P2 realism scene's plan (client/e2e/realismScene.ts): living room x 0..5,
// bedroom x 5..8.6 / y 0..3.5, kitchen x 5..8.6 / y 3.5..6.5; doors d1 (living
// ↔ bedroom) and d2 (living ↔ kitchen), no door to the outside.
const realism = (): Level =>
  level({
    walls: [
      thick(wall('n1', 0, 0, 5, 0), 0.25),
      thick(wall('n2', 5, 0, 8.6, 0), 0.25),
      thick(wall('e1', 8.6, 0, 8.6, 3.5), 0.25),
      thick(wall('e2', 8.6, 3.5, 8.6, 6.5), 0.25),
      thick(wall('s2', 8.6, 6.5, 5, 6.5), 0.25),
      thick(wall('s1', 5, 6.5, 0, 6.5), 0.25),
      thick(wall('w', 0, 6.5, 0, 0), 0.25),
      thick(wall('m1', 5, 0, 5, 3.5), 0.12),
      thick(wall('m2', 5, 3.5, 5, 6.5), 0.12),
      thick(wall('k', 5, 3.5, 8.6, 3.5), 0.12),
    ],
    openings: [
      { id: 'd1', type: 'door', wallId: 'm1', offset: 0.5, width: 0.9, height: 2.1 },
      { id: 'd2', type: 'door', wallId: 'm2', offset: 0.6, width: 0.9, height: 2.1 },
      {
        id: 'win1',
        type: 'window',
        wallId: 'n1',
        offset: 0.5,
        width: 1.6,
        height: 1.4,
        sillHeight: 0.9,
      },
    ],
    labels: [
      { id: 'l1', position: { x: 2.5, y: 3.25 }, text: 'Living room' },
      { id: 'l2', position: { x: 6.8, y: 1.75 }, text: 'Bedroom' },
      { id: 'l3', position: { x: 6.8, y: 5 }, text: 'Kitchen' },
    ],
    items: [
      sofa('sofa', 2.5, 5.8, {
        baseSize: { x: 2, y: 0.85, z: 0.88 },
        rotation: { x: 0, y: Math.PI, z: 0 },
      }),
      sofa('table', 6.4, 4.5, { baseSize: { x: 1.2, y: 0.75, z: 1.3 } }),
    ],
  })

const roomName = (lv: Level, p: Point) => roomAt(levelRooms(lv), p)?.name

const door = (
  id: string,
  wallId: string,
  width: number,
  extra: Partial<Opening> = {},
): Opening => ({
  id,
  type: 'door',
  wallId,
  offset: 0.5,
  width,
  height: 2.1,
  ...extra,
})

// Two 3 m × 3 m rooms side by side, the wall between them (x = 3) with one door.
const twoRooms = (doorWidth: number): Level =>
  level({
    walls: [
      wall('t1', 0, 0, 3, 0),
      wall('t2', 3, 0, 6, 0),
      wall('r', 6, 0, 6, 3),
      wall('b2', 6, 3, 3, 3),
      wall('b1', 3, 3, 0, 3),
      wall('l', 0, 3, 0, 0),
      thick(wall('mid', 3, 0, 3, 3), 0.12),
    ],
    openings: [door('d', 'mid', doorWidth)],
  })

describe('moveWalker: walls', () => {
  test('a wall stops the walker at its face (half its thickness + the body radius)', () => {
    const at = walkTo(level({ walls: room4x3() }), { x: 2, y: 1.5 }, { x: 7, y: 1.5 })
    expect(at.x).toBeCloseTo(4 - 0.1 - BODY_RADIUS, 3)
    expect(at.y).toBeCloseTo(1.5, 6)
  })

  test('walking into a wall at an angle slides along it', () => {
    const at = walkTo(level({ walls: room4x3() }), { x: 2, y: 1 }, { x: 5, y: 1.5 })
    expect(at.x).toBeCloseTo(3.65, 3)
    expect(at.y).toBeCloseTo(1.5, 3)
  })

  test('a long step (a slow frame) cannot tunnel through a thin wall', () => {
    const thin = level({ walls: room4x3().map((w) => thick(w, 0.02)) })
    const at = walkTo(thin, { x: 2, y: 1.5 }, { x: 40, y: 1.5 })
    expect(at.x).toBeLessThan(4)
    expect(at.x).toBeCloseTo(4 - 0.01 - BODY_RADIUS, 3)
  })

  test('a curved wall blocks along its bulge, even where it has a door', () => {
    const curved = { ...wall('c', 0, 0, 4, 0), curvature: -1 } // bulges to -y
    const lv = level({ walls: [curved], openings: [door('d', 'c', 0.9)] })
    const at = walkTo(lv, { x: 2, y: 2 }, { x: 2, y: -3 })
    // The bulge's middle is 0.5 m off the chord (half the control point's offset).
    expect(at.y).toBeCloseTo(-0.5 + 0.1 + BODY_RADIUS, 1)
    expect(at.y).toBeGreaterThan(-0.5)
  })

  test('a window does not let the walker through (the wall below the sill blocks)', () => {
    const lv = level({
      walls: room4x3(),
      openings: [door('win', 'w1', 1.6, { type: 'window', sillHeight: 0.9, height: 1.4 })],
    })
    const at = walkTo(lv, { x: 2, y: 1.5 }, { x: 2, y: -3 })
    expect(at.y).toBeCloseTo(0.1 + BODY_RADIUS, 3)
  })
})

describe('moveWalker: doors', () => {
  test('through every door of the realism scene and back', () => {
    const lv = realism()
    const toBedroom = walkTo(lv, { x: 3, y: 1.75 }, { x: 7, y: 1.75 })
    expect(toBedroom.x).toBeCloseTo(7, 6)
    expect(roomName(lv, toBedroom)).toBe('Bedroom')
    const back = walkTo(lv, toBedroom, { x: 3, y: 1.75 })
    expect(back.x).toBeCloseTo(3, 6)
    expect(roomName(lv, back)).toBe('Living room')

    const toKitchen = walkTo(lv, { x: 4, y: 5.3 }, { x: 5.5, y: 5.3 })
    expect(toKitchen).toEqual({ x: 5.5, y: 5.3 })
    expect(roomName(lv, toKitchen)).toBe('Kitchen')
    expect(walkTo(lv, toKitchen, { x: 4, y: 5.3 })).toEqual({ x: 4, y: 5.3 })
  })

  test('a 0.7 m door lets the body through; a 0.45 m one does not', () => {
    expect(walkTo(twoRooms(0.7), { x: 1.5, y: 1.5 }, { x: 4.5, y: 1.5 }).x).toBeCloseTo(4.5)
    const narrow = walkTo(twoRooms(0.45), { x: 1.5, y: 1.5 }, { x: 4.5, y: 1.5 })
    expect(narrow.x).toBeLessThan(3)
  })

  test('the open door leaf blocks (it stands in the bedroom, by the hinge)', () => {
    // d1's leaf: x 5.06..5.86, y 1.35..1.39.
    const at = walkTo(realism(), { x: 5.5, y: 0.8 }, { x: 5.5, y: 2.5 })
    expect(at.y).toBeCloseTo(1.35 - BODY_RADIUS, 3)
  })

  test('the door head is above the head: it does not block', () => {
    const obstacles = walkObstacles(twoRooms(0.9))
    expect(isFreeSpot(obstacles, { x: 3, y: 1.6 })).toBe(true)
    expect(isFreeSpot(obstacles, { x: 3, y: 0.5 })).toBe(false)
  })
})

describe('moveWalker: furniture', () => {
  const withItems = (items: Level['items']) => level({ walls: room4x3(), items })

  test('a sofa blocks; the walker slides along it', () => {
    // The sofa covers x 1..3, y 2.05..2.95.
    const at = walkTo(withItems([sofa('s', 2, 2.5)]), { x: 2, y: 0.8 }, { x: 2.5, y: 2.5 })
    expect(at.y).toBeCloseTo(2.05 - BODY_RADIUS, 3)
    expect(at.x).toBeCloseTo(2.5, 3)
  })

  test('a rug does not block, nor does a shelf above the head', () => {
    const rug = sofa('rug', 2, 1.5, { baseSize: { x: 2, y: 0.01, z: 1.5 } })
    const shelf = sofa('shelf', 2, 1.5, { position: { x: 2, y: 1.5, elevation: 1.9 } })
    expect(walkObstacles(withItems([rug, shelf]))).toHaveLength(walkObstacles(withItems([])).length)
    expect(walkTo(withItems([rug, shelf]), { x: 0.5, y: 1.5 }, { x: 3.5, y: 1.5 }).x).toBeCloseTo(
      3.5,
    )
  })

  test('starting inside a piece pushes the walker out', () => {
    const at = moveWalker(
      walkObstacles(withItems([sofa('s', 2, 1.5)])),
      { x: 2, y: 1.4 },
      {
        x: 0,
        y: 0,
      },
    )
    expect(at.y).toBeCloseTo(1.05 - BODY_RADIUS, 3)
  })
})

describe('walkStart', () => {
  const free = (lv: Level, pose: WalkerPose) => isFreeSpot(walkObstacles(lv), pose.position)

  test('just inside a door in an outside wall, facing in', () => {
    const lv = level({ walls: room4x3(), openings: [door('front', 'w1', 0.9)] })
    const pose = walkStart(lv)
    expect(pose.position.x).toBeCloseTo(2)
    expect(pose.position.y).toBeCloseTo(0.1 + BODY_RADIUS + 0.15)
    expect(pose.heading).toBeCloseTo(Math.PI / 2)
    expect(free(lv, pose)).toBe(true)
  })

  test('facing in whichever side the room is on', () => {
    // w2 runs +y at x = 4: its left normal is -x, into the room.
    const lv = level({ walls: room4x3(), openings: [door('front', 'w2', 0.9)] })
    expect(Math.cos(walkStart(lv).heading)).toBeCloseTo(-1)
    // The same wall drawn the other way round: its left is outside.
    const flipped = room4x3().map((w) => (w.id === 'w2' ? wall('w2', 4, 3, 4, 0) : w))
    const pose = walkStart(level({ walls: flipped, openings: [door('front', 'w2', 0.9)] }))
    expect(Math.cos(pose.heading)).toBeCloseTo(-1)
    expect(pose.position.x).toBeCloseTo(4 - 0.5)
  })

  test('no outside door: near the largest room centre, along its longer side', () => {
    const lv = realism()
    const pose = walkStart(lv)
    expect(roomName(lv, pose.position)).toBe('Living room')
    expect(pose.position).toEqual({ x: 2.5, y: 3.25 })
    expect(pose.heading).toBeCloseTo(Math.PI / 2)
    const wide = walkStart(level({ walls: room4x3() }))
    expect(wide.heading).toBe(0)
  })

  test('a piece on the room centre: the nearest free spot in the room', () => {
    const lv = level({ walls: room4x3(), items: [sofa('s', 2, 1.5)] })
    const pose = walkStart(lv)
    expect(free(lv, pose)).toBe(true)
    expect(roomAt(levelRooms(lv), pose.position)).not.toBeNull()
    expect(Math.abs(pose.position.y - 1.5)).toBeCloseTo(0.45 + BODY_RADIUS, 1)
  })

  test('no rooms: near the middle of the plan; nothing at all: the origin', () => {
    const lv = level({ walls: [wall('a', 0, 0, 4, 0)] })
    const pose = walkStart(lv)
    expect(free(lv, pose)).toBe(true)
    expect(Math.hypot(pose.position.x - 2, pose.position.y)).toBeLessThan(0.5)
    expect(walkStart(level())).toEqual({ position: { x: 0, y: 0 }, heading: 0 })
  })

  test('a room too full to stand in: a free spot outside it', () => {
    const big = sofa('s', 2, 1.5, { scale: { x: 3, y: 1, z: 5 } })
    const lv = level({ walls: room4x3(), items: [big] })
    const pose = walkStart(lv)
    expect(free(lv, pose)).toBe(true)
    expect(roomAt(levelRooms(lv), pose.position)).toBeNull()
  })

  test('nowhere free within reach: the middle of the area anyway', () => {
    const huge = sofa('s', 0, 0, { scale: { x: 20, y: 1, z: 20 } })
    expect(walkStart(level({ items: [huge] })).position).toEqual({ x: 0, y: 0 })
  })
})

describe('roomAt', () => {
  test('the room a point is in, the smallest when rooms nest, null outside', () => {
    const rooms = levelRooms(realism())
    expect(roomAt(rooms, { x: 1, y: 1 })?.name).toBe('Living room')
    expect(roomAt(rooms, { x: 7, y: 5 })?.name).toBe('Kitchen')
    expect(roomAt(rooms, { x: 20, y: 1 })).toBeNull()
    const outer = {
      ...rooms[0],
      id: 'outer',
      area: 1000,
      polygon: [
        { x: -50, y: -50 },
        { x: 50, y: -50 },
        { x: 50, y: 50 },
        { x: -50, y: 50 },
      ],
    }
    expect(roomAt([outer, ...rooms], { x: 1, y: 1 })?.name).toBe('Living room')
    expect(roomAt([...rooms, outer], { x: 20, y: 1 })?.id).toBe('outer')
  })
})
