import { describe, expect, test } from 'vitest'
import { homeToSceneV1, levelRooms } from '@xplor/home'
import type { CatalogItem, Recommender } from '../services/recommender'
import { ruleBasedRecommender } from '../services/recommender/ruleBased'
import {
  catalogItems,
  evalSuggestions,
  furnish,
  importPlan,
  insidePoint,
  planScale,
  summarize,
  tallyRoles,
  type EvalPlan,
  type PlanRow,
} from './evalSuggestionsFacts'

// A 600 × 400 px box split by a wall at x = 360, a door in it; at 40 px/m
// (doors 36 px = 0.9 m) that is a 9 × 10 m living room and a 6 × 10 m bedroom.
const plan: EvalPlan = {
  detection: {
    walls: [
      { id: 'n', startX: 0, startY: 0, endX: 600, endY: 0, thickness: 8 },
      { id: 'e', startX: 600, startY: 0, endX: 600, endY: 400, thickness: 8 },
      { id: 's', startX: 600, startY: 400, endX: 0, endY: 400, thickness: 8 },
      { id: 'w', startX: 0, startY: 400, endX: 0, endY: 0, thickness: 8 },
      { id: 'm', startX: 360, startY: 0, endX: 360, endY: 400, thickness: 8 },
    ],
    doors: [{ id: 'd', x: 360, y: 200, width: 36 }],
    windows: [],
  },
  rooms: [
    {
      name: 'LivingRoom',
      points: [
        [0, 0],
        [360, 0],
        [360, 400],
        [0, 400],
      ],
    },
    {
      name: 'Bedroom',
      points: [
        [360, 0],
        [600, 0],
        [600, 400],
        [360, 400],
      ],
    },
    { name: 'Undefined', points: [] },
  ],
  doorWidths: [36, 34, 38],
}

const piece = (
  id: string,
  tags: string[],
  roomTypes: string[],
  [x, y, z]: [number, number, number],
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
  styles: ['modern'],
  credit: null,
})

const catalog = [
  piece('bed', ['bed', 'double'], ['bedroom'], [1.6, 0.5, 2]),
  piece('sofa', ['sofa'], ['living'], [2, 0.8, 0.9]),
]
// Enough for a bedroom set (bed + 2 nightstands) and a living set (sofa + coffee table).
const setCatalog = [
  ...catalog,
  piece('nightstand', ['nightstand'], ['bedroom'], [0.45, 0.5, 0.4]),
  piece('coffee', ['coffee table'], ['living'], [1, 0.4, 0.6]),
]

describe('planScale', () => {
  test('the median door is 0.9 m', () => {
    expect(planScale([36, 34, 38])).toBeCloseTo(40)
    expect(planScale([30, 42])).toBeCloseTo(40)
    expect(planScale([])).toBeNull()
    expect(planScale([0])).toBeNull()
  })
})

describe('insidePoint', () => {
  test('the vertex mean, or a scanned point for a shape that misses it', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ]
    expect(insidePoint(square)).toEqual({ x: 1, y: 1 })
    // A thin L: its vertex mean (1.5, 1.5) is outside it.
    const l = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.5, y: 4 },
      { x: 0, y: 4 },
    ]
    const p = insidePoint(l)!
    expect(p.x < 0.5 || p.y < 0.5).toBe(true)
    expect(
      insidePoint([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]),
    ).toBeNull()
  })
})

describe('importPlan', () => {
  test('imports at the doors scale and names the rooms from the labels', () => {
    const home = importPlan(plan)!
    expect(home.style).toBe('modern')
    const rooms = levelRooms(home.levels[0])
    expect(rooms.map((r) => [r.type, Math.round(r.area)]).sort()).toEqual([
      ['bedroom', 60],
      ['living', 90],
    ])
  })

  test('null without doors or with a broken detection', () => {
    expect(importPlan({ ...plan, doorWidths: [] })).toBeNull()
    expect(importPlan({ ...plan, detection: { walls: [{ id: 'x' }] } })).toBeNull()
  })
})

describe('furnish', () => {
  test('adds every suggestion the rules accept, and counts the refused ones', () => {
    const home = importPlan(plan)!
    const done = furnish(home, ruleBasedRecommender, catalog)
    expect(done.pieces.map((p) => p.role).sort()).toEqual(['bed', 'sofa'])
    expect(done.refused).toBe(0)
    expect(done.home.levels[0].items).toHaveLength(2)
    // Both pieces are modern, the default style.
    expect(done).toMatchObject({ inStyle: 2, otherStyle: 0 })
    // A classic home: both are of another style.
    expect(furnish(home, ruleBasedRecommender, catalog, 'classic')).toMatchObject({
      inStyle: 0,
      otherStyle: 2,
    })

    // A recommender that offers the same spot twice, and a piece without a size.
    const twice: Recommender = {
      name: 'twice',
      recommend: (input) =>
        ruleBasedRecommender.recommend(input).map((r) => ({
          ...r,
          suggestions: [
            ...r.suggestions,
            ...r.suggestions,
            { ...r.suggestions[0], item: { ...r.suggestions[0].item, dimensions: null } },
          ],
        })),
    }
    const again = furnish(home, twice, catalog)
    expect(again.offered).toBe(6)
    expect(again.pieces).toHaveLength(2)
    expect(again.refused).toBe(4)
  })

  test('groups mode: each group is one addItems, refused whole', () => {
    const home = importPlan(plan)!
    const done = furnish(home, ruleBasedRecommender, setCatalog, undefined, 'groups')
    const roles = done.pieces.map((p) => p.role)
    expect(roles).toContain('bed')
    expect(roles.filter((r) => r === 'nightstand')).toHaveLength(2)
    expect(roles).toContain('sofa')
    expect(done.refused).toBe(0)
    expect(done.offered).toBe(done.pieces.length)
    expect(done.home.levels[0].items).toHaveLength(done.pieces.length)

    // The same group twice: the second overlaps the first and is refused whole;
    // a group with a piece without a size is refused whole too.
    const twice: Recommender = {
      name: 'twice',
      recommend: (input) =>
        ruleBasedRecommender.recommend(input).map((r) => ({
          ...r,
          // Asked again once the groups are in: none left.
          groups: !r.groups.length
            ? []
            : [
                r.groups[0],
                r.groups[0],
                {
                  ...r.groups[0],
                  pieces: [
                    {
                      ...r.groups[0].pieces[0],
                      item: { ...r.groups[0].pieces[0].item, dimensions: null },
                    },
                  ],
                },
              ],
        })),
    }
    const again = furnish(home, twice, setCatalog, undefined, 'groups')
    const sizes = ruleBasedRecommender
      .recommend({ scene: homeToSceneV1(home), catalog: setCatalog, limit: 20 })
      .map((r) => r.groups[0].pieces.length)
    expect(again.pieces).toHaveLength(sizes[0] + sizes[1])
    expect(again.refused).toBe(sizes[0] + sizes[1] + 2)
  })
})

describe('evalSuggestions', () => {
  test('one row per plan and recommender, skipped plans listed, a summary', () => {
    const ticks = [0, 5, 10, 25]
    const out = evalSuggestions(
      { split: 'test', plans: { a: plan, b: { ...plan, doorWidths: [] } } },
      [ruleBasedRecommender],
      catalog,
      () => ticks.shift() ?? 0,
    )
    expect(out.split).toBe('test')
    expect(out.skipped).toEqual(['b'])
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0]).toMatchObject({ plan: 'a', recommender: 'rules-v1', pieces: 2, ms: 5 })
    expect(out.summary['rules-v1']).toMatchObject({
      plans: 1,
      pieces: 2,
      essentials: 1,
      roomsComplete: 1,
      msPerPlan: 5,
    })
  })

  test('both modes: a row and a summary each, groups named apart', () => {
    const out = evalSuggestions(
      { plans: { a: plan } },
      [ruleBasedRecommender],
      setCatalog,
      undefined,
      ['singles', 'groups'],
    )
    expect(out.rows.map((r) => r.recommender)).toEqual(['rules-v1', 'rules-v1 groups'])
    expect(Object.keys(out.summary)).toEqual(['rules-v1', 'rules-v1 groups'])
    expect(out.summary['rules-v1 groups'].pieces).toBeGreaterThan(out.summary['rules-v1'].pieces)
  })

  test('summarize: rates of what was checked, zero when nothing was', () => {
    expect(summarize([]).essentials).toBe(0)
    expect(summarize([]).msPerPlan).toBe(0)
    const row = { blockedDoors: 1, doors: 3, roles: {} } as unknown as PlanRow
    expect(summarize([row]).blockedDoors).toBeCloseTo(0.3333)
  })
})

describe('tallyRoles', () => {
  test('pieces and problems per role, summed by summarize', () => {
    const roles = tallyRoles(
      [
        { itemId: 'a', role: 'bed', roomId: 'r' },
        { itemId: 'b', role: 'bed', roomId: 'r' },
      ],
      [
        { itemId: 'a', role: 'bed', kind: 'clearance' },
        { itemId: 'c', role: 'sofa', kind: 'window' },
      ],
    )
    expect(roles).toEqual({
      bed: { pieces: 2, door: 0, window: 0, clearance: 1, unreachable: 0 },
      sofa: { pieces: 0, door: 0, window: 1, clearance: 0, unreachable: 0 },
    })
    const row = { roles } as PlanRow
    expect(summarize([row, row]).roles.bed.pieces).toBe(4)
  })
})

describe('catalogItems', () => {
  test('the catalog files as the recommender sees them', () => {
    const items = catalogItems([
      {
        source: 'test',
        license: 'CC0-1.0',
        items: [
          {
            slug: 'chair',
            name: 'Chair',
            category: 'seating',
            model: 'chair.glb',
            dimensions: { x: 0.5, y: 0.9, z: 0.5 },
            roomTypes: ['dining'],
          },
        ],
      } as never,
    ])
    expect(items).toEqual([
      expect.objectContaining({
        id: 'test-chair',
        fileUrl: '/static/furniture/models/chair.glb',
        dimensions: { x: 0.5, y: 0.9, z: 0.5 },
        tags: [],
        placement: 'floor',
      }),
    ])
  })
})
