import { test } from 'vitest'
import assert from 'node:assert/strict'
import type { HomeV1 } from '@xplor/home'
import { home, room4x3, sofa, wall } from '../../../shared/home/src/fixtures/home'
import { knownRefs, summarizeHome } from './summary'

// Two rooms side by side: 4 x 3 (w1-w4) and 2 x 3 to its right, a door
// between them, a window and a front door on the first.
function twoRooms(): HomeV1 {
  return {
    ...home({
      walls: [...room4x3(), wall('w5', 4, 0, 6, 0), wall('w6', 6, 0, 6, 3), wall('w7', 6, 3, 4, 3)],
      openings: [
        { id: 'door-between', type: 'door', wallId: 'w2', offset: 0.5, width: 0.9, height: 2.1 },
        {
          id: 'win',
          type: 'window',
          wallId: 'w1',
          offset: 0.5,
          width: 1,
          height: 1,
          sillHeight: 1,
        },
        { id: 'front', type: 'door', wallId: 'w4', offset: 0.5, width: 0.9, height: 2.1 },
      ],
      labels: [{ id: 'l1', position: { x: 2, y: 1.5 }, text: 'Living room' }],
      items: [
        sofa('sofa-1', 2, 2),
        sofa('lamp', 5, 1, { name: undefined, source: '/models/Floor Lamp.glb' }),
        sofa('far', 20, 20, { name: '  ' }),
      ],
    }),
    style: 'scandinavian',
  }
}

test('rooms, their furniture, windows and doors under short ids', () => {
  const summary = summarizeHome(twoRooms())
  assert.equal(
    summary.text,
    [
      'Style: Scandinavian',
      'Rooms:',
      'r1 "Living room" (living, 12 m²)',
      '  items: i1 Sofa',
      '  windows: o2',
      '  doors: o1 to r2, o3 outside',
      'r2 unnamed (bathroom, 6 m²)',
      '  items: i2 Floor Lamp',
      '  doors: o1 to r1',
      'Outside rooms: i3 sofa',
      'Selected: nothing',
    ].join('\n'),
  )
  assert.equal(summary.refs.items.get('i1'), 'sofa-1')
  assert.equal(summary.refs.openings.get('o3'), 'front')
  assert.equal(summary.refs.rooms.get('r2'), 'room-2')
  assert.equal(summary.levelId, 'level-1')
  const known = knownRefs(summary)
  assert.ok(known.items.has('i3') && known.rooms.has('r1') && known.openings.has('o2'))
})

test('the selection is named; a home without rooms says so', () => {
  const selected = summarizeHome(twoRooms(), { selectedItemId: 'lamp', selectedRoomId: 'room-1' })
  assert.match(selected.text, /Selected: i2, r1$/)

  const empty = summarizeHome(home({ items: [sofa('s', 1, 1)] }))
  assert.match(empty.text, /^Style: none\nRooms:\n\(no rooms: the plan has no closed walls\)/)
  assert.match(empty.text, /Outside rooms: i1 Sofa/)
})

test('an opening on a missing wall belongs to no room', () => {
  const h = twoRooms()
  h.levels[0].openings.push({
    id: 'lost',
    type: 'window',
    wallId: 'gone',
    offset: 0.5,
    width: 1,
    height: 1,
  })
  const summary = summarizeHome(h)
  assert.equal(summary.refs.openings.get('o4'), 'lost')
  assert.doesNotMatch(summary.text, /o4/)
})
