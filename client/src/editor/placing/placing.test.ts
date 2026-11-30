import { describe, expect, test } from 'vitest'
import { applyHomeCommand, describeLevel, editingArea, emptyHome, type HomeV1 } from '@xplor/home'
import {
  addItemNear,
  clampToArea,
  defaultSpot,
  freeSpotNear,
  modelItem,
  newLight,
  primitiveItem,
  towardRooms,
} from './placing'

const room = (width = 6, length = 4): HomeV1 =>
  emptyHome({ wallHeight: 2.7, area: { width, length } })
const levelId = (home: HomeV1) => home.levels[0].id

describe('where new things go', () => {
  const area = editingArea(room().levels[0])

  test('default spots step across a 4-wide grid around the middle, inside the edges', () => {
    expect(defaultSpot(0, area)).toEqual({ x: -1.2, y: -1.2 })
    expect(defaultSpot(1, area).x).toBeCloseTo(-0.4)
    expect(defaultSpot(4, area)).toEqual({ x: -1.2, y: expect.closeTo(-0.4) })
    // Far along: held 0.5 m in from the edge.
    expect(defaultSpot(3 + 4 * 20, area)).toEqual({ x: expect.closeTo(1.2), y: 1.5 })
  })

  test('points are kept inside the area', () => {
    expect(clampToArea({ x: 10, y: -10 }, area)).toEqual({ x: 3, y: -2 })
    expect(clampToArea({ x: 1, y: 1 }, area)).toEqual({ x: 1, y: 1 })
  })

  test('the free spot nearest a point: the point itself when free, else around it', () => {
    let home = room()
    const add = (spot: { x: number; y: number }) => ({
      type: 'addItems' as const,
      levelId: levelId(home),
      items: [{ ...primitiveItem('cube', spot), id: `c${spot.x},${spot.y}` }],
    })
    const first = freeSpotNear(home, { x: 0, y: 0 }, add)
    expect(first?.type === 'addItems' && first.items[0].position).toEqual({
      x: 0,
      y: 0,
      elevation: 0,
    })
    const r = applyHomeCommand(home, first!)
    if (!r.ok) throw new Error(r.reason)
    home = r.doc
    // The middle is taken: the next cube goes next to it, not into it.
    const second = freeSpotNear(home, { x: 0, y: 0 }, add)
    expect(second).not.toBeNull()
    expect(applyHomeCommand(home, second!).ok).toBe(true)
  })

  test('no free spot near: null', () => {
    // A slab covering everything within reach.
    const slab = {
      ...primitiveItem('cube', { x: 0, y: 0 }),
      id: 'slab',
      baseSize: { x: 20, y: 1, z: 20 },
    }
    const home = room(30, 30)
    home.levels[0].items = [slab]
    const cube = (spot: { x: number; y: number }) => ({
      type: 'addItems' as const,
      levelId: levelId(home),
      items: [{ ...primitiveItem('cube', spot), id: 'c' }],
    })
    expect(freeSpotNear(home, { x: 0, y: 0 }, cube)).toBeNull()
  })

  test('new items and lights', () => {
    const model = modelItem(
      { source: '/s.glb', name: 'Sofa', catalogId: 'k-sofa', baseSize: { x: 2, y: 1, z: 1 } },
      { x: 1, y: 2, elevation: 0 },
      Math.PI,
    )
    expect(model).toMatchObject({
      kind: 'model',
      name: 'Sofa',
      catalogId: 'k-sofa',
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    })
    expect(
      modelItem({ source: '/s.glb', name: 'A', baseSize: model.baseSize }, model.position),
    ).not.toHaveProperty('catalogId')
    expect(primitiveItem('sphere', { x: 0, y: 0 })).toMatchObject({
      name: 'Sphere',
      source: 'sphere',
    })
    expect(primitiveItem('cube', { x: 0, y: 0 }).name).toBe('Cube')
    expect(newLight({ x: 1, y: 1 })).toMatchObject({ type: 'point', position: { elevation: 1.2 } })
  })
})

describe('adding furniture near a point', () => {
  const bed = (spot: { x: number; y: number }, size = { x: 1.65, y: 0.65, z: 2.1 }) =>
    modelItem({ source: '/bed.glb', name: 'Bed', baseSize: size }, { ...spot, elevation: 0 })

  test('lands on the point when it is free, inside the editing area', () => {
    const home = room()
    const area = editingArea(home.levels[0])
    const command = addItemNear(home, home.levels[0], area, { x: 1, y: 0.5 }, (s) => bed(s))
    expect(command?.items[0].position).toEqual({ x: 1, y: 0.5, elevation: 0 })
  })

  test('a point outside the area is pulled into it first', () => {
    const home = room()
    const area = editingArea(home.levels[0])
    const command = addItemNear(home, home.levels[0], area, { x: 50, y: 50 }, (s) => bed(s))
    expect(command).not.toBeNull()
    expect(applyHomeCommand(home, command!).ok).toBe(true)
    const { x, y } = command!.items[0].position
    expect(x).toBeLessThanOrEqual(3)
    expect(y).toBeLessThanOrEqual(2)
  })

  test('two beds of different sizes never overlap: the second one moves aside', () => {
    let home = room()
    const area = editingArea(home.levels[0])
    const first = addItemNear(home, home.levels[0], area, { x: 0, y: 0 }, (s) => bed(s))!
    const r = applyHomeCommand(home, first)
    if (!r.ok) throw new Error(r.reason)
    home = r.doc
    const single = { x: 1, y: 0.65, z: 2.05 }
    const second = addItemNear(home, home.levels[0], area, { x: 0, y: 0 }, (s) => bed(s, single))!
    expect(second.items[0].position).not.toEqual({ x: 0, y: 0, elevation: 0 })
    expect(second.items[0].baseSize).toEqual(single)
    expect(applyHomeCommand(home, second).ok).toBe(true)
  })

  test('no room for it: null', () => {
    // A slab covering everything within reach.
    const home = room(30, 30)
    home.levels[0].items = [
      { ...primitiveItem('cube', { x: 0, y: 0 }), id: 'slab', baseSize: { x: 20, y: 1, z: 20 } },
    ]
    const area = editingArea(home.levels[0])
    expect(addItemNear(home, home.levels[0], area, { x: 0, y: 0 }, (s) => bed(s))).toBeNull()
  })
})

describe('new furniture lands in a room', () => {
  // A 4 × 3 m room (x 0..4, y 0..3) in a 12 × 12 m editing area.
  const withRoom = (): HomeV1 => {
    const home = room(12, 12)
    const corners = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ]
    home.levels[0].walls = corners.map((start, i) => ({
      id: `w${i}`,
      start,
      end: corners[(i + 1) % 4],
      thickness: 0.1,
    }))
    return home
  }
  const chair = (spot: { x: number; y: number }) =>
    modelItem(
      { source: '/chair.glb', name: 'Chair', baseSize: { x: 0.5, y: 0.9, z: 0.5 } },
      { ...spot, elevation: 0 },
    )
  const rooms = (home: HomeV1) => describeLevel(home.levels[0]).rooms

  test('towardRooms: a point in a room stays; outside, the middle of the nearest room', () => {
    const home = withRoom()
    expect(towardRooms({ x: 1, y: 1 }, rooms(home))).toEqual({ x: 1, y: 1 })
    expect(towardRooms({ x: -4, y: -4 }, rooms(home))).toEqual({ x: 2, y: 1.5 })
    expect(towardRooms({ x: -4, y: -4 }, [])).toEqual({ x: -4, y: -4 })
  })

  test('asked for outside the house (empty board), it goes into the room', () => {
    const home = withRoom()
    const area = editingArea(home.levels[0])
    const command = addItemNear(home, home.levels[0], area, { x: -5, y: 5 }, chair)!
    const at = command.items[0].position
    expect(at).toEqual({ x: 2, y: 1.5, elevation: 0 })
    const after = applyHomeCommand(home, command)
    if (!after.ok) throw new Error(after.reason)
    expect(describeLevel(after.doc.levels[0]).itemRoom[command.items[0].id]).not.toBeNull()
  })

  test('the search never settles outside every room, even when that spot is nearer', () => {
    const home = withRoom()
    // The room's middle and its ring are taken by a table, so the nearest free
    // spots lie outside; the next free spots inside the room win.
    home.levels[0].items = [
      {
        ...primitiveItem('cube', { x: 2, y: 1.5 }),
        id: 'table',
        baseSize: { x: 2.8, y: 0.75, z: 1.6 },
      },
    ]
    const area = editingArea(home.levels[0])
    const command = addItemNear(home, home.levels[0], area, { x: 2, y: 1.5 }, chair)!
    const { x, y } = command.items[0].position
    expect(x > 0 && x < 4 && y > 0 && y < 3).toBe(true)
  })
})
