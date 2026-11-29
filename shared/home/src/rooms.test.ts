import { describe, expect, test } from 'vitest'
import { describeRoom, detectRooms, roomTypeFromName, roomTypeFromShape } from './rooms'
import { room4x3, wall } from './fixtures/home'

describe('detectRooms', () => {
  test('a closed loop of walls is one room with its area', () => {
    const rooms = detectRooms(room4x3())
    expect(rooms).toHaveLength(1)
    expect(rooms[0].area).toBeCloseTo(12)
    expect(rooms[0].polygon).toHaveLength(4)
  })

  test('a wall across the room makes two rooms', () => {
    const walls = [
      wall('a', 0, 0, 2, 0),
      wall('b', 2, 0, 4, 0),
      wall('c', 4, 0, 4, 3),
      wall('d', 4, 3, 2, 3),
      wall('e', 2, 3, 0, 3),
      wall('f', 0, 3, 0, 0),
      wall('mid', 2, 0, 2, 3),
    ]
    const areas = detectRooms(walls).map((r) => r.area)
    expect(areas.sort()).toEqual([6, 6])
  })

  test('an open plan (or too few walls) has no rooms', () => {
    expect(detectRooms(room4x3().slice(0, 3))).toEqual([])
    expect(
      detectRooms([wall('a', 0, 0, 1, 0), wall('b', 1, 0, 1, 1), wall('c', 5, 5, 6, 5)]),
    ).toEqual([])
  })
})

describe('room names and types', () => {
  test('a name decides the type when it names a known kind', () => {
    expect(roomTypeFromName('Master Bath')).toBe('bathroom')
    expect(roomTypeFromName('Bedroom2')).toBe('bedroom')
    expect(roomTypeFromName('Garage')).toBeNull()
  })

  test('otherwise the size and shape do', () => {
    const rect = (w: number, h: number) => [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ]
    expect(roomTypeFromShape(rect(6, 1.2), 7.2)).toBe('hallway')
    expect(roomTypeFromShape(rect(1, 2), 2)).toBe('other')
    expect(roomTypeFromShape(rect(2, 2.5), 5)).toBe('bathroom')
    expect(roomTypeFromShape(rect(3, 4), 12)).toBe('bedroom')
    expect(roomTypeFromShape(rect(5, 5), 25)).toBe('living')
  })

  test('the first label inside the room names it', () => {
    const polygon = detectRooms(room4x3())[0].polygon
    const labels = [
      { position: { x: 9, y: 9 }, text: 'Kitchen' },
      { position: { x: 1, y: 1 }, text: '  ' },
      { position: { x: 2, y: 1 }, text: ' Study ' },
    ]
    expect(describeRoom(polygon, 12, labels)).toEqual({ name: 'Study', type: 'office' })
    expect(describeRoom(polygon, 12, [])).toEqual({ type: 'bedroom' })
  })
})
