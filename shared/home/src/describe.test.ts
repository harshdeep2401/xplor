import { describe, expect, test } from 'vitest'
import { conflictKey, describeConflict, describeHome, editingArea, fitArea } from './describe'
import { home, L, room4x3, sofa } from './fixtures/home'
import type { Conflict } from './describe'

describe('editing area', () => {
  test('a level without walls uses its stored area, else 10 m x 10 m, centred on the origin', () => {
    expect(editingArea(home().levels[0])).toEqual({
      centre: { x: 0, y: 0 },
      width: 10,
      length: 10,
      height: 2.7,
    })
    expect(editingArea(home({ area: { width: 6, length: 8 } }).levels[0])).toMatchObject({
      width: 6,
      length: 8,
    })
  })

  test('a level with walls: the plan plus a margin, centred on it, as high as the tallest wall', () => {
    const walls = room4x3()
    walls[0] = { ...walls[0], height: 3.2 }
    expect(editingArea(home({ walls }).levels[0])).toEqual({
      centre: { x: 2, y: 1.5 },
      width: 6,
      length: 5,
      height: 3.2,
    })
    expect(fitArea(0.5)).toBe(4)
  })
})

describe('describeHome', () => {
  test('rooms with names, types and the items standing in them', () => {
    const doc = home({
      walls: room4x3(),
      labels: [{ id: 't', position: { x: 1, y: 1 }, text: 'Living room' }],
      items: [sofa('in', 2, 1.5), sofa('out', 8, 8)],
    })
    const [facts] = describeHome(doc).levels
    expect(facts.levelId).toBe(L)
    expect(facts.rooms).toHaveLength(1)
    expect(facts.rooms[0]).toMatchObject({ id: 'room-1', name: 'Living room', type: 'living' })
    expect(facts.rooms[0].itemIds).toEqual(['in'])
    expect(facts.itemRoom).toEqual({ in: 'room-1', out: null })
    expect(facts.conflicts).toContainEqual({ kind: 'itemOutsideRooms', itemId: 'out' })
  })

  test('conflicts: an item in a wall, items overlapping, openings that do not fit', () => {
    const doc = home({
      walls: room4x3(),
      openings: [
        { id: 'big', type: 'door', wallId: 'w3', offset: 0.5, width: 5, height: 2 },
        { id: 'lost', type: 'door', wallId: 'gone', offset: 0.5, width: 1, height: 2 },
      ],
      items: [sofa('a', 1.2, 0.4), sofa('b', 2, 1.5), sofa('c', 2.5, 1.5)],
    })
    const kinds = describeHome(doc).levels[0].conflicts.map(conflictKey)
    expect(kinds).toEqual(
      expect.arrayContaining([
        'itemInWall:a',
        'itemsOverlap:b|c',
        'openingDoesNotFit:big',
        'openingWithoutWall:lost',
      ]),
    )
  })

  test('touching, a rug under a sofa, and an item in a doorway are fine', () => {
    const doc = home({
      walls: room4x3(),
      openings: [{ id: 'd', type: 'door', wallId: 'w1', offset: 0.5, width: 1.2, height: 2.1 }],
      items: [
        // a spans x 0.11..2.11 and b 2.11..3.81: they touch; the walls' faces are at 0.1 and 3.9.
        sofa('a', 1.11, 1.5),
        sofa('b', 2.96, 1.5, { baseSize: { x: 1.7, y: 0.8, z: 0.9 } }),
        sofa('rug', 2, 1.5, { baseSize: { x: 3, y: 0.01, z: 2 } }),
        sofa('door', 2, 0, { baseSize: { x: 1, y: 2, z: 0.15 } }),
      ],
    })
    const conflicts = describeHome(doc).levels[0].conflicts
    expect(conflicts.filter((c) => c.kind !== 'itemOutsideRooms')).toEqual([])
  })

  test('nothing is outside every room when the level has no rooms', () => {
    const doc = home({ items: [sofa('a', 0, 0)] })
    expect(describeHome(doc).levels[0].conflicts).toEqual([])
  })
})

describe('describeConflict', () => {
  const level = home({ items: [sofa('a', 0, 0), sofa('b', 0, 0, { name: undefined })] }).levels[0]
  test.each<[Conflict, string]>([
    [{ kind: 'itemInWall', itemId: 'a', wallId: 'w' }, '"Sofa" would be inside a wall.'],
    [{ kind: 'itemsOverlap', itemIds: ['a', 'b'] }, '"Sofa" and item b would overlap.'],
    [{ kind: 'itemOutsideRooms', itemId: 'b' }, 'item b would be outside every room.'],
    [
      { kind: 'openingDoesNotFit', openingId: 'o', wallId: 'w' },
      "Opening o doesn't fit on its wall.",
    ],
    [{ kind: 'openingWithoutWall', openingId: 'o', wallId: 'w' }, 'Opening o has no wall w.'],
  ])('%j', (conflict, words) => {
    expect(describeConflict(conflict, level)).toBe(words)
  })
})
