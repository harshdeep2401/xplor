import { describe, expect, test } from 'vitest'
import { applyHomeCommand, itemSolid, type HomeV1, type Item } from '@xplor/home'
import { planRestyle } from './restyle'
import type { CatalogItem } from './recommender/types'

const piece = (
  id: string,
  styles: CatalogItem['styles'],
  tags: string[],
  [x, y, z]: [number, number, number],
  roomTypes = ['bedroom'],
): CatalogItem => ({
  id,
  name: id,
  category: null,
  fileUrl: `/models/${id}.glb`,
  thumbnailUrl: null,
  dimensions: { x, y, z },
  roomTypes,
  tags,
  placement: 'floor',
  styles,
  credit: null,
})

const catalog: CatalogItem[] = [
  piece('k-bed', ['simple'], ['bed', 'double'], [1.6, 0.5, 2]),
  piece('k-ns', ['simple'], ['nightstand'], [0.4, 0.5, 0.4]),
  piece('k-lamp', [], ['table lamp'], [0.2, 0.3, 0.2]),
  piece('k-pillow', ['simple'], ['pillow'], [0.4, 0.1, 0.3]),
  piece('k-ward', ['simple'], ['wardrobe'], [1, 2, 0.6]),
  piece('k-sofa', ['simple'], ['sofa'], [2, 0.8, 0.9], ['living']),
  // Modern: two beds (the closer in size is picked), a taller nightstand, a
  // wardrobe too wide for where the old one stands, no lamp, no sofa.
  piece('m-bed-small', ['modern'], ['bed', 'single'], [1, 0.5, 2]),
  piece('m-bed', ['modern'], ['bed', 'double'], [1.8, 0.9, 2.2]),
  piece('m-ns', ['modern'], ['nightstand'], [0.45, 0.6, 0.4]),
  piece('m-ward', ['modern'], ['wardrobe'], [4.8, 2, 0.6]),
  piece('c-bed', ['classic'], ['bed'], [1.6, 1, 2]),
]

const item = (
  id: string,
  catalogId: string | undefined,
  [x, y]: [number, number],
  size: [number, number, number],
  elevation = 0,
  turn = 0,
): Item => ({
  id,
  name: `My ${id}`,
  kind: 'model',
  source: `/models/${catalogId ?? id}.glb`,
  ...(catalogId ? { catalogId } : {}),
  baseSize: { x: size[0], y: size[1], z: size[2] },
  position: { x, y, elevation },
  rotation: { x: 0, y: turn, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})

// A 5 × 4 m bedroom (walls 10 cm thick, centred on the room's edge). The bed's
// back is against the north wall (front = +y), a nightstand beside it with a
// lamp on top, a pillow, a wardrobe against the south wall, an imported model.
function bedroom(items: Item[] = defaultItems()): HomeV1 {
  return {
    version: 'home-v1',
    levels: [
      {
        id: 'L1',
        elevation: 0,
        wallHeight: 2.7,
        walls: [
          { id: 'n', start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, thickness: 0.1 },
          { id: 'e', start: { x: 5, y: 0 }, end: { x: 5, y: 4 }, thickness: 0.1 },
          { id: 's', start: { x: 5, y: 4 }, end: { x: 0, y: 4 }, thickness: 0.1 },
          { id: 'w', start: { x: 0, y: 4 }, end: { x: 0, y: 0 }, thickness: 0.1 },
        ],
        openings: [],
        labels: [{ id: 'lbl', position: { x: 2.5, y: 2 }, text: 'Bedroom' }],
        items,
        lights: [],
      },
    ],
  }
}

function defaultItems(): Item[] {
  return [
    item('lamp', 'k-lamp', [1.2, 0.27], [0.2, 0.3, 0.2], 0.5),
    item('bed', 'k-bed', [2.5, 1.06], [1.6, 0.5, 2]),
    item('ns', 'k-ns', [1.2, 0.27], [0.4, 0.5, 0.4]),
    item('pillow', 'k-pillow', [4, 2], [0.4, 0.1, 0.3]),
    // Back to the south wall: turned to face north (-y).
    item('ward', 'k-ward', [4, 3.64], [1, 2, 0.6], 0, Math.PI),
    item('mine', undefined, [0.6, 3], [0.3, 0.3, 0.3]),
  ]
}

const itemsOf = (home: HomeV1) => new Map(home.levels[0].items.map((i) => [i.id, i]))

function applied(home: HomeV1, plan: ReturnType<typeof planRestyle>): HomeV1 {
  expect(plan.command?.type).toBe('batch')
  const result = applyHomeCommand(home, plan.command!)
  if (!result.ok) throw new Error(result.reason)
  return result.doc
}

describe('planRestyle', () => {
  test('swaps each piece for the closest-sized piece of the style that does the same job', () => {
    const home = bedroom()
    const plan = planRestyle({ home, catalog, style: 'modern' })
    expect(plan.swapped).toEqual([
      { itemId: 'bed', from: 'My bed', to: 'm-bed', role: 'bed' },
      { itemId: 'ns', from: 'My ns', to: 'm-ns', role: 'nightstand' },
    ])
    const after = itemsOf(applied(home, plan))
    // Same id (the selection stays), the catalog's piece at its real size.
    expect(after.get('bed')).toMatchObject({
      name: 'm-bed',
      catalogId: 'm-bed',
      source: '/models/m-bed.glb',
      baseSize: { x: 1.8, y: 0.9, z: 2.2 },
      scale: { x: 1, y: 1, z: 1 },
    })
    // Back against the wall where it was (y = 0.06), not pushed into it.
    const back = (i: Item) => i.position.y - (i.baseSize.z * i.scale.z) / 2
    expect(back(after.get('bed')!)).toBeCloseTo(0.06, 9)
    // The imported model is left alone.
    expect(after.get('mine')).toEqual(home.levels[0].items.find((i) => i.id === 'mine'))
  })

  test('what stood on a swapped piece moves with its new top', () => {
    const home = bedroom()
    const after = itemsOf(applied(home, planRestyle({ home, catalog, style: 'modern' })))
    expect(after.get('lamp')!.position.elevation).toBeCloseTo(0.6, 9)
    expect(itemSolid(after.get('lamp')!).bottom).toBeCloseTo(itemSolid(after.get('ns')!).top, 9)
  })

  test('a piece with no match or no room stays as it is and is reported', () => {
    const home = bedroom()
    const plan = planRestyle({ home, catalog, style: 'modern' })
    // In the bedroom kit's order (bed, nightstand, wardrobe, lamp…), decor last.
    expect(plan.kept).toEqual([
      // 4.8 m wide where the old one stands: it would be in the east wall.
      { itemId: 'ward', name: 'My ward', role: 'wardrobe', reason: 'noRoom' },
      { itemId: 'lamp', name: 'My lamp', role: 'table lamp', reason: 'noMatch' },
      // Decor fills no role.
      { itemId: 'pillow', name: 'My pillow', role: null, reason: 'noMatch' },
    ])
    const before = itemsOf(home)
    const after = itemsOf(applied(home, plan))
    for (const id of ['ward', 'pillow']) expect(after.get(id)).toEqual(before.get(id))
  })

  test('when the closest piece would collide, the next one that fits is taken', () => {
    // A nightstand right beside the bed: the 1.8 m modern bed would hit it.
    const home = bedroom([
      item('bed', 'k-bed', [2.5, 1.06], [1.6, 0.5, 2]),
      item('ns', 'k-ns', [1.45, 0.27], [0.4, 0.5, 0.4]),
    ])
    const plan = planRestyle({
      home,
      catalog: catalog.filter((c) => c.id !== 'm-ns'),
      style: 'modern',
    })
    expect(plan.swapped).toEqual([
      { itemId: 'bed', from: 'My bed', to: 'm-bed-small', role: 'bed' },
    ])
    applied(home, plan)
  })

  test('the whole home also takes the style; one room keeps the home style as it is', () => {
    const home = bedroom()
    const whole = planRestyle({ home, catalog, style: 'modern' })
    expect(applied(home, whole).style).toBe('modern')

    const room = planRestyle({ home, catalog, style: 'modern', roomId: 'room-1', levelId: 'L1' })
    expect(room.swapped.map((s) => s.itemId)).toEqual(['bed', 'ns'])
    expect(applied(home, room).style).toBeUndefined()
    expect(planRestyle({ home, catalog, style: 'modern', roomId: 'room-9' })).toEqual({
      command: null,
      swapped: [],
      kept: [],
      alreadyInStyle: 0,
    })
  })

  test('pieces already in the style are counted, not swapped; nothing to do = no command', () => {
    const home = { ...bedroom(), style: 'simple' as const }
    const plan = planRestyle({ home, catalog, style: 'simple' })
    // A row without styles (the lamp) is Kenney, so simple too.
    expect(plan).toEqual({ command: null, swapped: [], kept: [], alreadyInStyle: 5 })
    // Without a home style, the whole-home restyle still sets it.
    expect(planRestyle({ home: bedroom(), catalog, style: 'simple' }).command).toEqual({
      type: 'batch',
      commands: [{ type: 'setStyle', style: 'simple' }],
    })
  })

  test("the room type's pieces come first, any room's when the style has none for it", () => {
    // A bed standing in a living room: the classic bed lists bedroom only.
    const living: HomeV1 = bedroom([item('bed', 'k-bed', [2.5, 1.06], [1.6, 0.5, 2])])
    living.levels[0].labels[0].text = 'Living room'
    const plan = planRestyle({ home: living, catalog, style: 'classic' })
    expect(plan.swapped.map((s) => s.to)).toEqual(['c-bed'])
  })

  test('a piece without a catalogId is known by its model file (older projects)', () => {
    const { catalogId: _id, ...bed } = item('bed', 'k-bed', [2.5, 1.06], [1.6, 0.5, 2])
    const plan = planRestyle({ home: bedroom([bed]), catalog, style: 'modern' })
    expect(plan.swapped).toEqual([{ itemId: 'bed', from: 'My bed', to: 'm-bed', role: 'bed' }])
  })

  test('the plan is the same every time', () => {
    const home = bedroom()
    expect(planRestyle({ home, catalog, style: 'modern' })).toEqual(
      planRestyle({ home, catalog, style: 'modern' }),
    )
  })
})
