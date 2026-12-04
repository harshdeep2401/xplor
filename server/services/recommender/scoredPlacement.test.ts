import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { sceneFromCanvas } from '../converter/testing'
import type { CanvasV2, SceneV1 } from '../converter/types'
import { type Box, collides, frontOf, insideRoom } from './geometry'
import { isFlat } from './placement'
import {
  NEEDS,
  accessSpots,
  blocksWindow,
  needZones,
  scoredRecommender,
  viewDepth,
} from './scoredPlacement'
import type { CatalogItem, RoomSuggestions, Suggestion } from './types'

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
const byRole = (r: RoomSuggestions, role: string) => r.suggestions.find((s) => s.role === role)
const recommend = (scene: SceneV1) => {
  const rooms = scoredRecommender.recommend({ scene, catalog, limit: 20 })
  assert.equal(rooms.length, 1)
  return rooms[0]
}

// Inside the room, nothing overlapping, and the same answer twice.
function assertConsistent(scene: SceneV1, r: RoomSuggestions) {
  const poly = scene.rooms![0].floorPolygon
  const boxes = r.suggestions.map(boxOf)
  boxes.forEach((b, i) => {
    assert.ok(insideRoom(b, poly, 0.05), `${r.suggestions[i].item.name} inside the room`)
    boxes.forEach((o, j) => {
      if (j <= i || isFlat(b) !== isFlat(o)) return
      assert.ok(
        !collides(b, o, 0),
        `${r.suggestions[i].item.name} vs ${r.suggestions[j].item.name}`,
      )
    })
  })
  assert.deepEqual(scoredRecommender.recommend({ scene, catalog, limit: 20 }), [r])
}

const windowBox = (scene: SceneV1, wallId: string): Box => {
  const w = scene.walls.find((x) => x.id === wallId)!
  const o = w.openings!.find((x) => x.type === 'window')!
  const dx = w.end.x - w.start.x
  const dz = w.end.z - w.start.z
  return {
    centre: { x: w.start.x + dx * o.center, z: w.start.z + dz * o.center },
    angle: Math.atan2(-dz, dx),
    hw: o.width / 2,
    hd: w.thickness / 2 + 0.3,
    y0: 0,
    y1: 100,
  }
}

const unit: Box = { centre: { x: 0, z: 0 }, angle: 0, hw: 0.5, hd: 0.3, y0: 0, y1: 1 }

test('needZones: in front, behind, both, or either long side of a bed', () => {
  const front = needZones(unit, { sides: 'front', depth: 0.6 })
  assert.equal(front.all, true)
  assert.deepEqual(front.zones[0].centre, { x: 0, z: 0.6 })
  assert.ok(Math.abs(front.zones[0].hd - 0.3) < 1e-9)
  const back = needZones(unit, { sides: 'back', depth: 0.4 })
  assert.ok(Math.abs(back.zones[0].centre.z + 0.5) < 1e-9)
  assert.equal(needZones(unit, { sides: 'frontAndBack', depth: 0.4 }).zones.length, 2)
  const bed: Box = { ...unit, hw: 0.8, hd: 1 }
  const sides = needZones(bed, NEEDS.bed)
  assert.equal(sides.all, false)
  assert.equal(sides.zones.length, 2)
  // From 0.5 m past the head to the foot.
  assert.ok(Math.abs(sides.zones[0].hd - 0.75) < 1e-9)
  assert.ok(Math.abs(sides.zones[0].centre.x - (0.8 + 0.3)) < 1e-9)
})

test('accessSpots: just off the side a piece is used from', () => {
  assert.equal(accessSpots(unit, { sides: 'front', depth: 0.6 }).length, 3)
  assert.ok(accessSpots(unit, { sides: 'front', depth: 0.6 }).every((p) => p.z > 0.3))
  assert.ok(accessSpots(unit, { sides: 'back', depth: 0.4 }).every((p) => p.z < -0.3))
  assert.equal(accessSpots(unit, { sides: 'frontAndBack', depth: 0.4 }).length, 6)
  const beside = accessSpots(unit, { sides: 'bedSide', depth: 0.6 })
  assert.deepEqual(
    beside.map((p) => Math.sign(p.x)),
    [1, -1],
  )
})

test('blocksWindow counts what stands on a piece; flat pieces never block', () => {
  const windows = [{ zone: { ...unit, hw: 1, hd: 0.4, y1: 100 }, sill: 0.9 }]
  const low: Box = { ...unit, y1: 0.6 }
  assert.equal(blocksWindow(low, 0, windows), false)
  assert.equal(blocksWindow(low, 0.45, windows), true, 'a lamp on the nightstand')
  assert.equal(blocksWindow({ ...unit, y1: 0.02 }, 5, windows), false)
  const away: Box = { ...unit, centre: { x: 5, z: 0 } }
  assert.equal(blocksWindow(away, 0, windows), false)
})

test('viewDepth: free floor ahead of a piece to the room edge', () => {
  const square = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 4 },
    { x: 0, z: 4 },
  ]
  const sofa: Box = { centre: { x: 2, z: 0.5 }, angle: 0, hw: 1, hd: 0.4, y0: 0, y1: 0.8 }
  assert.ok(Math.abs(viewDepth(sofa, square, 0.1) - (4 - 0.9 - 0.1)) < 1e-9)
  assert.equal(viewDepth({ ...sofa, centre: { x: 9, z: 9 } }, square, 0.1), 0)
})

test('rules-v2 bedroom: tall pieces keep off the window, pieces keep their free floor', () => {
  // The window is in the middle of the longest wall, where v1 puts the bed.
  const scene = room(4, 3.4, 'Bedroom', [
    { wall: 'n', at: 0.5, type: 'window', width: 1.2 },
    { wall: 's', at: 0.8, type: 'door', width: 0.9 },
  ])
  const r = recommend(scene)
  assert.equal(r.suggestions[0].role, 'bed')
  assertConsistent(scene, r)
  const win = windowBox(scene, 'n')
  const poly = scene.rooms![0].floorPolygon
  const all = r.suggestions.map(boxOf)
  for (const s of r.suggestions) {
    const b = boxOf(s)
    if (b.y1 > 1) assert.ok(!collides(b, win, 0), `${s.role} in front of the window`)
    const need = NEEDS[s.role]
    if (!need) continue
    const { zones, all: every } = needZones(b, need)
    const clear = zones.map(
      (z) =>
        insideRoom(z, poly, 0.05) &&
        all.every(
          (o, k) =>
            r.suggestions[k] === s ||
            isFlat(o) ||
            (need.partners ?? []).includes(r.suggestions[k].role) ||
            !collides(z, o, 0),
        ),
    )
    assert.ok(every ? !clear.includes(false) : clear.includes(true), `${s.role} has its floor`)
  }
})

test('rules-v2 living room: the TV stand and the sofa face each other', () => {
  const scene = room(5, 4, 'Living room', [
    { wall: 'e', at: 0.5, type: 'window', width: 1.5 },
    { wall: 's', at: 0.2, type: 'door', width: 0.9 },
  ])
  const r = recommend(scene)
  assertConsistent(scene, r)
  const sofa = boxOf(byRole(r, 'sofa')!)
  const stand = boxOf(byRole(r, 'tvStand')!)
  const d = { x: stand.centre.x - sofa.centre.x, z: stand.centre.z - sofa.centre.z }
  const len = Math.hypot(d.x, d.z)
  const fs = frontOf(sofa.angle)
  const ft = frontOf(stand.angle)
  assert.ok((fs.x * d.x + fs.z * d.z) / len > Math.cos(Math.PI / 6), 'sofa looks at the TV')
  assert.ok(-(ft.x * d.x + ft.z * d.z) / len > Math.cos(Math.PI / 6), 'TV looks at the sofa')
})

test('rules-v2 keeps the must-haves in a cramped room and leaves extras out', () => {
  // 2.4 × 2.6 m bedroom, window and door on the long walls: no clean spot for a bed.
  const scene = room(2.4, 2.6, 'Bedroom', [
    { wall: 'w', at: 0.5, type: 'window', width: 1.2 },
    { wall: 'e', at: 0.5, type: 'window', width: 1.2 },
    { wall: 's', at: 0.5, type: 'door', width: 0.9 },
  ])
  const r = recommend(scene)
  assert.ok(byRole(r, 'bed'), 'the bed is still suggested')
  assertConsistent(scene, r)
  const v1Like = r.suggestions.length
  assert.ok(v1Like <= 4, `few extras in a cramped room (${v1Like})`)
})

test('rules-v2 leaves room for the must-haves to come: toilet and basin in a tiny bathroom', () => {
  // 1.85 × 1.55 m (from a test plan where the toilet once took the basin's only wall).
  for (const at of [0.25, 0.5, 0.75]) {
    const scene = room(1.85, 1.55, 'Bathroom', [{ wall: 's', at, type: 'door', width: 0.8 }])
    const r = recommend(scene)
    assert.ok(byRole(r, 'toilet'), `toilet (door at ${at})`)
    assert.ok(byRole(r, 'basin'), `basin (door at ${at})`)
    assertConsistent(scene, r)
  }
})

test('rules-v2 kitchen and bathroom: fixtures in, doors kept clear', () => {
  for (const [label, w, d] of [
    ['Kitchen', 3, 3.5],
    ['Bathroom', 2.2, 2.4],
  ] as const) {
    const scene = room(w, d, label, [{ wall: 's', at: 0.5, type: 'door', width: 0.9 }])
    const r = recommend(scene)
    assertConsistent(scene, r)
    const door: Box = {
      centre: { x: w / 2, z: d },
      angle: 0,
      hw: 0.5,
      hd: 0.9,
      y0: 0,
      y1: 2.1,
    }
    for (const s of r.suggestions) {
      const b = boxOf(s)
      if (!isFlat(b) && b.y0 < 2.1) assert.ok(!collides(b, door, 0), `${s.role} in the doorway`)
    }
    const roles = new Set(r.suggestions.map((s) => s.role))
    const must = label === 'Kitchen' ? ['fridge', 'stove', 'kitchenSink'] : ['toilet', 'basin']
    for (const role of must) assert.ok(roles.has(role), `${label}: ${role}`)
  }
})

test('rules-v2 hallway, dining room and office: mat at the door, light overhead, sets complete', () => {
  const hall = room(2.2, 3.5, 'Hall', [{ wall: 's', at: 0.5, type: 'door', width: 0.9 }])
  const h = recommend(hall)
  assertConsistent(hall, h)
  const mat = byRole(h, 'doormat')!
  assert.ok(Math.abs(mat.placement.position.x - 1.1) < 1e-6 && mat.placement.position.z > 3)
  const light = byRole(h, 'pendant')
  if (light) assert.ok(light.placement.position.y >= 1.8, 'hangs above head height')

  const dining = room(4, 3.6, 'Dining room', [{ wall: 'w', at: 0.3, type: 'door', width: 0.9 }])
  const d = recommend(dining)
  assertConsistent(dining, d)
  assert.ok(byRole(d, 'diningTable'))
  // One piece per role per request, as in v1: the whole set of chairs is P6.2's group.
  assert.ok(byRole(d, 'diningChair'))

  const office = room(3, 3, 'Office', [
    { wall: 'n', at: 0.5, type: 'window', width: 1 },
    { wall: 's', at: 0.8, type: 'door', width: 0.9 },
  ])
  const o = recommend(office)
  assertConsistent(office, o)
  assert.ok(byRole(o, 'desk') && byRole(o, 'officeChair'))
})

test('rules-v2 hangs a long pendant over the table, never over open floor at head height', () => {
  // A modern pendant 1.2 m long: on a 2.8 m ceiling it hangs to 1.6 m.
  const long: CatalogItem = {
    ...catalog.find((c) => c.tags.includes('pendant'))!,
    id: 'long-pendant',
    dimensions: { x: 0.4, y: 1.2, z: 0.4 },
    styles: ['modern'],
  }
  const withLong = [long, ...catalog]
  const ask = (scene: SceneV1) =>
    scoredRecommender.recommend({ scene, catalog: withLong, limit: 20, style: 'modern' })[0]

  const dining = room(4, 3.6, 'Dining room', [{ wall: 'w', at: 0.3, type: 'door', width: 0.9 }])
  const d = ask(dining)
  const light = byRole(d, 'pendant')!
  assert.equal(light.item.id, 'long-pendant', 'the home style piece')
  const table = boxOf(byRole(d, 'diningTable')!)
  const p = light.placement.position
  assert.ok(
    Math.abs(p.x - table.centre.x) < table.hw + table.hd &&
      Math.abs(p.z - table.centre.z) < table.hw + table.hd,
    'over the table',
  )

  // A hall has nothing to hang it over: the short one, above head height.
  const hall = ask(room(2.2, 3.5, 'Hall', [{ wall: 's', at: 0.5, type: 'door', width: 0.9 }]))
  const hallLight = byRole(hall, 'pendant')
  if (hallLight) {
    assert.notEqual(hallLight.item.id, 'long-pendant')
    assert.ok(hallLight.placement.position.y >= 1.8)
  }
})

test('rules-v2 works around furniture already there and keeps its free floor', () => {
  // A wardrobe against the north wall, facing south: 0.8 m in front stays free.
  const scene = room(3.6, 3.6, 'Bedroom', [{ wall: 's', at: 0.8, type: 'door', width: 0.9 }])
  const wardrobe = catalog.find((c) => c.tags.includes('wardrobe'))!
  const size = wardrobe.dimensions!
  scene.assets = [
    {
      id: 'w',
      kind: 'model',
      source: wardrobe.fileUrl,
      catalogId: wardrobe.id,
      baseSize: size,
      transform: {
        position: { x: 1.8, y: 0, z: 0.06 + size.z / 2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    },
  ]
  const r = recommend(scene)
  assert.equal(byRole(r, 'wardrobe'), undefined, 'no second wardrobe')
  const front: Box = {
    centre: { x: 1.8, z: 0.06 + size.z + 0.4 },
    angle: 0,
    hw: size.x / 2,
    hd: 0.4,
    y0: 0,
    y1: 1.8,
  }
  for (const s of r.suggestions) {
    const b = boxOf(s)
    if (!isFlat(b) && b.y0 < 1.2) assert.ok(!collides(b, front, 0), `${s.role} in front of it`)
  }
  assertConsistent(scene, r)
})
