import { describe, test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import {
  applyHomeCommand,
  emptyHome,
  itemSolid,
  levelRooms,
  pointInPolygon,
  type HomeCommand,
  type HomeV1,
  type Item,
} from '@xplor/home'
import { EVAL_HOMES } from '../../scripts/assistantEvalHomes'
import { frontOf } from '../recommender/geometry'
import type { CatalogItem } from '../recommender/types'
import type { Intent } from './intent'
import { pointInside, resolveIntent, type Resolution } from './resolve'
import { summarizeHome } from './summary'

// The Kenney catalog, as the API would serve it (as in recommender.test.ts).
const raw = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'furniture-catalog.json'), 'utf8'),
) as {
  source: string
  items: (Omit<CatalogItem, 'id' | 'fileUrl' | 'thumbnailUrl' | 'styles' | 'credit'> & {
    slug: string
    model: string
  })[]
}
const catalog: CatalogItem[] = raw.items.map((i) => ({
  id: `${raw.source}-${i.slug}`,
  name: i.name,
  category: i.category,
  fileUrl: `/static/furniture/models/${i.model}`,
  thumbnailUrl: null,
  dimensions: i.dimensions,
  roomTypes: i.roomTypes,
  tags: i.tags,
  placement: i.placement,
  styles: [],
  credit: null,
}))

const flat = EVAL_HOMES.flat

// Resolve `intent` (written with document ids and room names) against `home`.
function resolve(home: HomeV1, intent: Partial<Intent> & Pick<Intent, 'action'>): Resolution {
  const summary = summarizeHome(home)
  const shortOf = (map: Map<string, string>, id?: string) =>
    id === undefined ? undefined : ([...map].find(([, doc]) => doc === id)?.[0] ?? id)
  const rooms = levelRooms(home.levels[0])
  const roomId = (name?: string) => rooms.find((r) => r.name === name)?.id ?? name
  const target = intent.target
  const short: Intent = {
    reply: 'Done as you asked.',
    ...intent,
    ...(intent.item ? { item: shortOf(summary.refs.items, intent.item) } : {}),
    ...(intent.room ? { room: shortOf(summary.refs.rooms, roomId(intent.room)) } : {}),
    ...(target
      ? {
          target:
            shortOf(summary.refs.items, target) !== target
              ? shortOf(summary.refs.items, target)
              : shortOf(summary.refs.openings, target),
        }
      : {}),
  } as Intent
  return resolveIntent({ home, summary, intent: short, catalog, newId: (p) => `${p}-new` })
}

function changed(res: Resolution): { command: HomeCommand; reply: string; select?: string } {
  assert.equal(res.kind, 'change', res.kind === 'refuse' ? res.reply : res.kind)
  return res as Extract<Resolution, { kind: 'change' }>
}

function applied(home: HomeV1, command: HomeCommand): HomeV1 {
  const result = applyHomeCommand(home, command)
  assert.ok(result.ok, result.ok ? '' : result.reason)
  return result.doc
}

const itemIn = (home: HomeV1, id: string) => home.levels[0].items.find((i) => i.id === id)!
const roomOf = (home: HomeV1, id: string) =>
  levelRooms(home.levels[0]).find((r) => r.itemIds.includes(id))?.name

function withItems(home: HomeV1, items: Item[]): HomeV1 {
  const level = home.levels[0]
  return { ...home, levels: [{ ...level, items: [...level.items, ...items] }] }
}

const lamp = (id: string, x: number, y: number, elevation: number): Item => ({
  id,
  name: 'Table lamp',
  kind: 'model',
  source: '/furniture/lamp.glb',
  baseSize: { x: 0.3, y: 0.5, z: 0.3 },
  position: { x, y, elevation },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})

const gap = (a: Item, b: { x: number; y: number }) =>
  Math.hypot(a.position.x - b.x, a.position.y - b.y)

describe('refusals the server writes', () => {
  test("`none` shows the model's own reply", () => {
    assert.deepEqual(resolve(flat, { action: 'none', reply: "I can't build walls." }), {
      kind: 'refuse',
      reason: 'model',
      reply: "I can't build walls.",
    })
  })

  test("furniture not in the library is refused by name (the user's answer 6)", () => {
    const res = resolve(flat, { action: 'add', what: 'other', otherWhat: 'a piano' })
    assert.deepEqual(res, {
      kind: 'refuse',
      reason: 'notInLibrary',
      reply: "I can't add a piano yet: it isn't in the furniture library.",
    })
  })

  test("a plan with no rooms can't take new furniture", () => {
    const res = resolve(emptyHome({ wallHeight: 2.7 }), { action: 'add', what: 'sofa' })
    assert.equal(res.kind, 'refuse')
    assert.equal(res.kind === 'refuse' && res.reason, 'noRooms')
  })

  test('a lamp for a nightstand, in a room with none, says what it needs', () => {
    const res = resolve(flat, { action: 'add', what: 'tableLamp', room: 'Kitchen' })
    assert.deepEqual(res, {
      kind: 'refuse',
      reason: 'needsAnchor',
      reply: 'A table lamp stands on a nightstand, and "Kitchen" has none yet: add one first.',
    })
  })

  test("a turn with no room to turn is refused with the home's reason", () => {
    // A wardrobe boxed in by walls just its size: turned, it fits nowhere near.
    const level = flat.levels[0]
    const box = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
      id,
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness: 0.1,
    })
    const home: HomeV1 = {
      ...flat,
      levels: [
        {
          ...level,
          walls: [
            box('a', 0, 0, 2.2, 0),
            box('b', 2.2, 0, 2.2, 0.8),
            box('c', 2.2, 0.8, 0, 0.8),
            box('d', 0, 0.8, 0, 0),
          ],
          openings: [],
          labels: [],
          items: [{ ...itemIn(flat, 'wardrobe'), position: { x: 1.1, y: 0.4, elevation: 0 } }],
        },
      ],
    }
    const res = resolve(home, { action: 'rotate', item: 'wardrobe', degrees: 90 })
    assert.equal(res.kind === 'refuse' && res.reason, 'blocked')
    assert.match(res.reply, /^I can't turn "Wardrobe" that way: .*wall/)
  })
})

describe('add', () => {
  test('a piece goes into the named room, from the library, as one addItems', () => {
    const res = changed(resolve(flat, { action: 'add', what: 'armchair', room: 'Bedroom' }))
    assert.equal(res.command.type, 'addItems')
    assert.equal(res.reply, 'Done as you asked.')
    assert.equal(res.select, 'item-new')
    const after = applied(flat, res.command)
    const added = itemIn(after, 'item-new')
    assert.equal(roomOf(after, 'item-new'), 'Bedroom')
    assert.ok(added.catalogId && catalog.some((c) => c.id === added.catalogId))
    assert.deepEqual(added.scale, { x: 1, y: 1, z: 1 })
  })

  test('with no room named, it goes where that kind of piece belongs', () => {
    const res = changed(resolve(flat, { action: 'add', what: 'desk' }))
    assert.equal(roomOf(applied(flat, res.command), 'item-new'), 'Office')
  })

  test('near a target: the closest free spot by it', () => {
    const res = changed(
      resolve(flat, { action: 'add', what: 'plant', target: 'living-window-1', relation: 'near' }),
    )
    const after = applied(flat, res.command)
    assert.equal(roomOf(after, 'item-new'), 'Living room')
    // The first living-room window is at (1.8, 0) on the top wall.
    assert.ok(gap(itemIn(after, 'item-new'), { x: 1.8, y: 0 }) < 1.8)
    assert.equal(res.reply, 'Done as you asked.')
  })

  test('on a named nightstand: the lamp stands on that one', () => {
    const res = changed(
      resolve(flat, { action: 'add', what: 'tableLamp', target: 'nightstand-2', relation: 'near' }),
    )
    const after = applied(flat, res.command)
    const added = itemIn(after, 'item-new')
    const stand = itemSolid(itemIn(after, 'nightstand-2'))
    assert.ok(Math.abs(added.position.elevation - stand.top) < 0.01)
    assert.ok(pointInPolygon(added.position, stand.footprint))
  })

  test('no space where asked: the best spot in the room, and the reply says so (answer 7)', () => {
    // Near the bed, but in the kitchen: never near it.
    const res = changed(
      resolve(flat, {
        action: 'add',
        what: 'bin',
        room: 'Kitchen',
        target: 'bed',
        relation: 'near',
      }),
    )
    assert.equal(roomOf(applied(flat, res.command), 'item-new'), 'Kitchen')
    assert.equal(
      res.reply,
      'There\'s no free space near "Double bed", so the bin goes elsewhere in "Kitchen".',
    )
  })
})

describe('move', () => {
  test('into another room', () => {
    const res = changed(resolve(flat, { action: 'move', item: 'armchair', room: 'Bedroom' }))
    const after = applied(flat, res.command)
    assert.equal(roomOf(after, 'armchair'), 'Bedroom')
    assert.equal(res.select, 'armchair')
  })

  test('near a window, what stands on it moving along', () => {
    const home = withItems(flat, [lamp('lamp', 0.7, 8.6, 0.55)])
    const res = changed(
      resolve(home, {
        action: 'move',
        item: 'nightstand-1',
        target: 'office-window',
        relation: 'near',
      }),
    )
    const after = applied(home, res.command)
    const stand = itemIn(after, 'nightstand-1')
    assert.equal(roomOf(after, 'nightstand-1'), 'Office')
    // The office window is in the middle of its bottom wall (6.5, 9).
    assert.ok(gap(stand, { x: 6.5, y: 9 }) < 1.8)
    const moved = itemIn(after, 'lamp')
    assert.ok(pointInPolygon(moved.position, itemSolid(stand).footprint))
    assert.equal(moved.position.elevation, 0.55)
  })
})

describe('rotate', () => {
  test('clockwise seen from above is a negative turn (the plan draws y down)', () => {
    const res = changed(resolve(flat, { action: 'rotate', item: 'armchair', degrees: 90 }))
    const turned = itemIn(applied(flat, res.command), 'armchair')
    assert.equal(turned.rotation.y, Number((-Math.PI / 2).toFixed(6)))
    // Its front went from +y (down the screen) to -x (left): clockwise on screen.
    const front = frontOf(turned.rotation.y)
    assert.ok(front.x < -0.99)
  })

  test('to face a target', () => {
    const res = changed(
      resolve(flat, { action: 'rotate', item: 'armchair', target: 'tv', relation: 'facing' }),
    )
    const chair = itemIn(applied(flat, res.command), 'armchair')
    const front = frontOf(chair.rotation.y)
    const to = { x: 3 - 1, z: 0.35 - 2 }
    const len = Math.hypot(to.x, to.z)
    assert.ok(front.x * (to.x / len) + front.z * (to.z / len) > 0.999)
  })

  test('half a turn takes what stands on it round too', () => {
    const res = changed(resolve(flat, { action: 'rotate', item: 'tv-stand', degrees: 180 }))
    assert.equal(res.command.type, 'batch')
    const after = applied(flat, res.command)
    assert.ok(Math.abs(Math.abs(itemIn(after, 'tv').rotation.y) - Math.PI) < 1e-5)
    assert.equal(itemIn(after, 'tv').position.elevation, 0.5)
  })

  test('already facing that way: nothing to change', () => {
    const res = resolve(flat, { action: 'rotate', item: 'armchair', degrees: 360 })
    assert.equal(res.kind === 'refuse' && res.reason, 'nothingToChange')
  })
})

describe('when the plain answer would not fit', () => {
  test('a desk turned against its wall moves a little, and the reply says so', () => {
    const res = changed(resolve(flat, { action: 'rotate', item: 'desk', degrees: -90 }))
    assert.equal(res.reply, 'Done as you asked. It moves a little to fit.')
    const desk = itemIn(applied(flat, res.command), 'desk')
    assert.equal(desk.rotation.y, Number((Math.PI / 2).toFixed(6)))
    assert.equal(roomOf(applied(flat, res.command), 'desk'), 'Office')
  })

  test('a coffee table in a room with no sofa goes on the floor, not refused', () => {
    const res = changed(resolve(flat, { action: 'move', item: 'coffee-table', room: 'Office' }))
    assert.equal(roomOf(applied(flat, res.command), 'coffee-table'), 'Office')
  })

  test('"make the sofa face the TV" with no wall free elsewhere turns it where it is', () => {
    const res = changed(
      resolve(flat, { action: 'move', item: 'sofa', target: 'tv', relation: 'facing' }),
    )
    const sofa = itemIn(applied(flat, res.command), 'sofa')
    assert.deepEqual(
      { x: sofa.position.x, y: sofa.position.y },
      { x: itemIn(flat, 'sofa').position.x, y: itemIn(flat, 'sofa').position.y },
    )
    assert.ok(frontOf(sofa.rotation.y).z < -0.99)
  })

  test('restyling a room with no library furniture says there is nothing to swap', () => {
    const res = resolve(flat, { action: 'restyle', style: 'classic', room: 'Bedroom' })
    assert.deepEqual(res, {
      kind: 'refuse',
      reason: 'nothingToChange',
      reply: 'None of the furniture in "Bedroom" is from the library, so there is nothing to swap.',
    })
  })
})

describe('delete, recolor, rename, restyle, suggest', () => {
  test('delete takes what stands on it too, and says so', () => {
    const home = withItems(flat, [lamp('lamp', 0.7, 8.6, 0.55)])
    const res = changed(
      resolve(home, { action: 'delete', item: 'nightstand-1', reply: 'Removing the nightstand.' }),
    )
    assert.deepEqual(res.command, {
      type: 'removeObjects',
      levelId: home.levels[0].id,
      ids: ['nightstand-1', 'lamp'],
    })
    assert.equal(res.reply, 'Removing the nightstand. "Table lamp" on it goes too.')
  })

  test('recolor sets the colour, and refuses the same one', () => {
    const res = changed(resolve(flat, { action: 'recolor', item: 'sofa', color: '#2255AA' }))
    assert.deepEqual(res.command, {
      type: 'updateItem',
      levelId: flat.levels[0].id,
      id: 'sofa',
      patch: { color: '#2255aa' },
    })
    const after = applied(flat, res.command)
    const again = resolve(after, { action: 'recolor', item: 'sofa', color: '#2255aa' })
    assert.equal(again.kind === 'refuse' && again.reason, 'nothingToChange')
  })

  test("rename changes the room's label, and so its kind", () => {
    const res = changed(resolve(flat, { action: 'renameRoom', room: 'Office', name: 'Guest room' }))
    assert.equal(res.command.type, 'updateLabel')
    const rooms = levelRooms(applied(flat, res.command).levels[0])
    assert.equal(rooms.find((r) => r.name === 'Guest room')?.type, 'bedroom')
  })

  test('a room with no label gets one inside it', () => {
    const level = flat.levels[0]
    const home = { ...flat, levels: [{ ...level, labels: [] }] }
    const office = levelRooms(level).find((r) => r.name === 'Office')!
    const summary = summarizeHome(home)
    const short = [...summary.refs.rooms].find(([, id]) => id === office.id)![0]
    const res = changed(
      resolveIntent({
        home,
        summary,
        catalog,
        intent: { action: 'renameRoom', room: short, name: 'Study', reply: 'Renaming.' },
        newId: (p) => `${p}-new`,
      }),
    )
    assert.equal(res.command.type, 'addLabels')
    const rooms = levelRooms(applied(home, res.command).levels[0])
    assert.equal(rooms.find((r) => r.id === office.id)?.name, 'Study')
  })

  test('restyle the whole home plans one command; furniture not from the library stays', () => {
    const res = changed(
      resolve(flat, { action: 'restyle', style: 'simple', reply: 'Going simple.' }),
    )
    assert.equal(applied(flat, res.command).style, 'simple')
  })

  test('suggest opens the room by its document id', () => {
    const office = levelRooms(flat.levels[0]).find((r) => r.name === 'Office')!
    assert.deepEqual(resolve(flat, { action: 'suggest', room: 'Office', reply: 'Ideas.' }), {
      kind: 'suggest',
      roomId: office.id,
      reply: 'Ideas.',
    })
  })
})

test('pointInside: the middle when inside, else a point well inside', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
  ]
  assert.deepEqual(pointInside(square), { x: 1, y: 1 })
  // An L whose corners' average falls outside it.
  const ell = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 0.5 },
    { x: 0.5, y: 0.5 },
    { x: 0.5, y: 4 },
    { x: 0, y: 4 },
  ]
  const p = pointInside(ell)
  assert.ok(pointInPolygon(p, ell))
})

// Every expected intent of the eval (assistant-cases.json, 56 requests), as a
// perfect model would answer, resolves: a change the home accepts, the
// suggestions, or (for `none`) the model's refusal. Model-free.
describe('the eval cases, answered perfectly', () => {
  const cases = (
    JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'assistant-cases.json'), 'utf8'),
    ) as { cases: { id: string; home: string; expect: Record<string, unknown> }[] }
  ).cases
  const HEX: Record<string, string> = {
    blue: '#2255aa',
    white: '#f4f4f4',
    green: '#2e8b57',
    red: '#c0392b',
  }
  const first = (v: unknown) => (Array.isArray(v) ? v[0] : v)

  for (const c of cases) {
    test(c.id, () => {
      const home = EVAL_HOMES[c.home]
      const intent = Object.fromEntries(
        Object.entries(c.expect)
          .filter(([, v]) => v !== null)
          .map(([k, v]) => [k, k === 'color' ? HEX[first(v) as string] : first(v)]),
      ) as Intent
      const res = resolve(home, intent)
      if (intent.action === 'none')
        return assert.equal(res.kind === 'refuse' && res.reason, 'model')
      if (intent.action === 'suggest') return assert.equal(res.kind, 'suggest')
      // The eval homes' furniture is not from the library: a room has nothing to swap.
      if (intent.action === 'restyle' && intent.room) {
        return assert.equal(res.kind === 'refuse' && res.reason, 'nothingToChange')
      }
      // The microwave stands on a counter cabinet; the eval kitchen has none.
      if (c.id === 'add-microwave-kitchen') {
        return assert.equal(res.kind === 'refuse' && res.reason, 'needsAnchor')
      }
      applied(home, changed(res).command)
    })
  }
})
