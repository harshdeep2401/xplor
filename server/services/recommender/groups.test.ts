import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { sceneFromCanvas } from '../converter/testing'
import type { CanvasV2, SceneAsset, SceneV1 } from '../converter/types'
import { type Box, collides, frontOf, insideRoom } from './geometry'
import { isFlat } from './placement'
import { groupReason, ruleBasedRecommender } from './ruleBased'
import { GROUPS, KITS } from './rules'
import { scoredRecommender } from './scoredPlacement'
import type {
  CatalogItem,
  Recommender,
  RoomSuggestions,
  Suggestion,
  SuggestionGroup,
} from './types'

// Furniture groups (P6.2): a set of pieces placed around each other and added
// as one unit. Same Kenney catalog and rooms as scoredPlacement.test.ts.

// The Kenney catalog, as the API would serve it (as in recommender.test.ts).
const raw = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'furniture-catalog.json'), 'utf8'),
) as {
  source: string
  items: {
    slug: string
    name: string
    category: string
    model: string
    dimensions: CatalogItem['dimensions']
    roomTypes: string[]
    tags: string[]
    placement: CatalogItem['placement']
  }[]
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

type Opening = { wall: 'n' | 'e' | 's' | 'w'; at: number; type: 'door' | 'window'; width: number }

// One rectangular room w × d metres (100 px/m), labelled, with openings.
// Walls: n along z = 0, e at x = w, s at z = d, w at x = 0.
function room(w: number, d: number, label: string, openings: Opening[] = []): SceneV1 {
  const W = w * 100
  const D = d * 100
  const canvas: CanvasV2 = {
    version: 'canvas-v2',
    scale: { pixelsPerMetre: 100 },
    wallHeight: 2.8,
    walls: [
      { id: 'n', start: { x: 0, y: 0 }, end: { x: W, y: 0 }, thickness: 10 },
      { id: 'e', start: { x: W, y: 0 }, end: { x: W, y: D }, thickness: 10 },
      { id: 's', start: { x: W, y: D }, end: { x: 0, y: D }, thickness: 10 },
      { id: 'w', start: { x: 0, y: D }, end: { x: 0, y: 0 }, thickness: 10 },
    ],
    openings: openings.map((o, i) => ({
      id: `o${i}`,
      type: o.type,
      wallId: o.wall,
      offset: o.at,
      width: o.width * 100,
      height: o.type === 'door' ? 2.1 : 1.2,
      ...(o.type === 'window' ? { sillHeight: 0.9 } : {}),
    })),
    labels: [{ id: 'l', position: { x: W / 2, y: D / 2 }, text: label }],
  }
  return sceneFromCanvas(canvas)
}

const boxOf = (s: Suggestion): Box => ({
  centre: { x: s.placement.position.x, z: s.placement.position.z },
  angle: s.placement.rotationY,
  hw: s.item.dimensions!.x / 2,
  hd: s.item.dimensions!.z / 2,
  y0: s.placement.position.y,
  y1: s.placement.position.y + s.item.dimensions!.y,
})

const door: Opening = { wall: 's', at: 0.5, type: 'door', width: 0.9 }
const window: Opening = { wall: 'n', at: 0.5, type: 'window', width: 1.2 }
const recommend = (scene: SceneV1, recommender: Recommender = scoredRecommender) => {
  const rooms = recommender.recommend({ scene, catalog, limit: 20 })
  assert.equal(rooms.length, 1)
  return rooms[0]
}
const group = (r: RoomSuggestions, id: string) => {
  const g = r.groups.find((x) => x.id === id)
  assert.ok(g, `group ${id} in ${r.groups.map((x) => x.id).join(', ')}`)
  return g
}
const roles = (g: SuggestionGroup) => g.pieces.map((p) => p.role)
const count = (g: SuggestionGroup, role: string) => roles(g).filter((r) => r === role).length

// A group's pieces sit inside the room and none overlaps another (or `others`).
function assertFits(scene: SceneV1, pieces: Suggestion[], others: Box[] = []) {
  const poly = scene.rooms![0].floorPolygon
  const boxes = pieces.map(boxOf)
  boxes.forEach((b, i) => {
    assert.ok(insideRoom(b, poly, 0.05), `${pieces[i].item.name} inside the room`)
    ;[...boxes.slice(i + 1), ...others].forEach((o) => {
      if (isFlat(b) === isFlat(o)) assert.ok(!collides(b, o, 0), `${pieces[i].item.name} overlaps`)
    })
  })
}

test('groupReason lists the pieces in the group order, counted', () => {
  const pieces = ['bed', 'nightstand', 'nightstand', 'wardrobe', 'tableLamp', 'tableLamp'].map(
    (role) => ({ role }),
  )
  assert.equal(
    groupReason(pieces, ['bed', 'nightstand', 'tableLamp', 'wardrobe']),
    'Bed, 2 nightstands, 2 table lamps and a wardrobe.',
  )
  assert.equal(groupReason([{ role: 'toilet' }, { role: 'basin' }]), 'Toilet and a basin.')
  assert.equal(groupReason([{ role: 'sofa' }]), 'Sofa.')
})

test('every room type with a kit has a group, roles from its kit', () => {
  for (const [type, defs] of Object.entries(GROUPS)) {
    const kit = new Set(KITS[type as keyof typeof KITS].map((e) => e.role))
    for (const def of defs)
      for (const r of def.roles) assert.ok(kit.has(r.role), `${def.id}: ${r.role} in ${type} kit`)
  }
})

test('a big bedroom gets a bed with a matching pair of nightstands, a lamp on each', () => {
  const scene = room(4, 4, 'Bedroom', [door, window])
  const r = recommend(scene)
  const g = group(r, 'bedroom-set')
  assert.equal(g.label, 'Bedroom set')
  assert.equal(g.reason, 'Bed, 2 nightstands, 2 table lamps and a wardrobe.')
  assert.deepEqual([count(g, 'bed'), count(g, 'nightstand'), count(g, 'tableLamp')], [1, 2, 2])
  const stands = g.pieces.filter((p) => p.role === 'nightstand')
  assert.equal(stands[0].item.id, stands[1].item.id)
  // Each lamp stands on a nightstand, one per nightstand.
  const lamps = g.pieces.filter((p) => p.role === 'tableLamp').map(boxOf)
  for (const s of stands.map(boxOf))
    assert.equal(lamps.filter((l) => collides(l, { ...s, y1: 10 }, 0)).length, 1)
  assert.equal(g.score, Math.max(...g.pieces.map((p) => p.score)))
  assertFits(scene, g.pieces)
  // Singles stay one per role.
  assert.equal(r.suggestions.filter((s) => s.role === 'nightstand').length, 1)
})

test('a small bedroom gets one nightstand and one lamp', () => {
  const g = group(recommend(room(3, 3, 'Bedroom', [door])), 'bedroom-set')
  assert.deepEqual([count(g, 'nightstand'), count(g, 'tableLamp')], [1, 1])
})

test('a dining set seats the room: the whole set of matching chairs round the table', () => {
  const scene = room(4, 4, 'Dining room', [door, window])
  const g = group(recommend(scene), 'dining-set')
  assert.equal(count(g, 'diningTable'), 1)
  assert.equal(count(g, 'diningChair'), 6)
  assert.equal(
    new Set(g.pieces.filter((p) => p.role === 'diningChair').map((p) => p.item.id)).size,
    1,
  )
  const table = boxOf(g.pieces.find((p) => p.role === 'diningTable')!)
  for (const chair of g.pieces.filter((p) => p.role === 'diningChair').map(boxOf)) {
    const d = Math.hypot(chair.centre.x - table.centre.x, chair.centre.z - table.centre.z)
    assert.ok(d < Math.hypot(table.hw, table.hd) + 0.6, 'chair at the table')
    // Facing the table.
    const f = frontOf(chair.angle)
    const to = { x: table.centre.x - chair.centre.x, z: table.centre.z - chair.centre.z }
    assert.ok(f.x * to.x + f.z * to.z > 0)
  }
  assertFits(scene, g.pieces)
})

test('a group is built round what the room has: the sofa stays, the rest anchors on it', () => {
  const empty = room(5, 4, 'Living room', [door, window])
  const sofa = group(recommend(empty), 'living-set').pieces.find((p) => p.role === 'sofa')!
  const scene: SceneV1 = {
    ...empty,
    assets: [
      {
        id: 'mine',
        kind: 'model',
        source: sofa.item.fileUrl,
        catalogId: sofa.item.id,
        baseSize: sofa.item.dimensions!,
        transform: {
          position: sofa.placement.position,
          rotation: { x: 0, y: sofa.placement.rotationY, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
      },
    ],
  }
  const g = group(recommend(scene), 'living-set')
  assert.ok(!roles(g).includes('sofa'))
  assert.ok(roles(g).includes('coffeeTable'))
  assert.equal(g.pieces.find((p) => p.role === 'coffeeTable')!.reason, 'Goes with the sofa.')
  assertFits(scene, g.pieces, [boxOf(sofa)])
})

test('no group when the room already has its pieces', () => {
  const scene = room(2, 2, 'Bathroom', [door])
  const set = group(recommend(scene), 'bathroom-set')
  const assets: SceneAsset[] = set.pieces.map((p, i) => ({
    id: `a${i}`,
    kind: 'model',
    source: p.item.fileUrl,
    catalogId: p.item.id,
    baseSize: p.item.dimensions!,
    transform: {
      position: p.placement.position,
      rotation: { x: 0, y: p.placement.rotationY, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
  }))
  assert.deepEqual(recommend({ ...scene, assets }).groups, [])
})

test('a big kitchen gets its fittings and a dining corner, placed around each other', () => {
  const scene = room(5, 4.5, 'Kitchen', [door, window])
  const r = recommend(scene)
  const fittings = group(r, 'kitchen-set')
  for (const role of ['fridge', 'stove', 'kitchenSink']) assert.ok(roles(fittings).includes(role))
  const corner = group(r, 'dining-corner')
  assert.deepEqual([count(corner, 'diningTable'), count(corner, 'diningChair')], [1, 2])
  assertFits(scene, [...fittings.pieces, ...corner.pieces])
})

test('groups are deterministic, and v1 offers them too (first fit)', () => {
  const scene = room(4, 4, 'Bedroom', [door, window])
  assert.deepEqual(recommend(scene), recommend(scene))
  const g = group(recommend(scene, ruleBasedRecommender), 'bedroom-set')
  assert.equal(count(g, 'nightstand'), 2)
  assertFits(scene, g.pieces)
})
