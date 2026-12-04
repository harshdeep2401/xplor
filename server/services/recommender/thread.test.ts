import { expect, test } from 'vitest'
import { sceneFromCanvas } from '../converter/testing'
import type { CanvasV2 } from '../converter/types'
import { ServiceUnavailableError } from '../../errors'
import { RECOMMENDERS, answer } from './registry'
import { scoredRecommender } from './scoredPlacement'
import { recommendOffThread } from './thread'
import type { CatalogItem, Recommender } from './types'

const piece = (id: string, tags: string[], [x, y, z]: [number, number, number]): CatalogItem => ({
  id,
  name: id,
  category: null,
  fileUrl: `/models/${id}.glb`,
  thumbnailUrl: null,
  dimensions: { x, y, z },
  roomTypes: ['bedroom'],
  tags,
  placement: 'floor',
  styles: ['modern'],
  credit: null,
})
const catalog = [
  piece('bed', ['bed', 'double'], [1.6, 0.5, 2]),
  piece('nightstand', ['nightstand'], [0.45, 0.5, 0.4]),
]

// A 4 × 4 m bedroom with a door.
const canvas: CanvasV2 = {
  version: 'canvas-v2',
  scale: { pixelsPerMetre: 100 },
  wallHeight: 2.8,
  walls: [
    { id: 'n', start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, thickness: 10 },
    { id: 'e', start: { x: 400, y: 0 }, end: { x: 400, y: 400 }, thickness: 10 },
    { id: 's', start: { x: 400, y: 400 }, end: { x: 0, y: 400 }, thickness: 10 },
    { id: 'w', start: { x: 0, y: 400 }, end: { x: 0, y: 0 }, thickness: 10 },
  ],
  openings: [{ id: 'd', type: 'door', wallId: 's', offset: 0.5, width: 90, height: 2.1 }],
  labels: [{ id: 'l', position: { x: 200, y: 200 }, text: 'Bedroom' }],
}
const input = { scene: sceneFromCanvas(canvas), catalog, style: 'modern' as const }

test('the thread answers as the recommender does on this thread', async () => {
  const rooms = await recommendOffThread('rules-v2', input)
  expect(rooms).toEqual(scoredRecommender.recommend(input))
  expect(rooms[0].suggestions.map((s) => s.role)).toContain('bed')
  // Asks in a row share the thread, each gets its own answer.
  const both = await Promise.all([
    recommendOffThread('rules-v1', input),
    recommendOffThread('rules-v2', input),
  ])
  expect(both[1]).toEqual(rooms)
}, 30_000)

test('an unknown recommender is refused with the reason', async () => {
  await expect(recommendOffThread('nope', input)).rejects.toThrow('No recommender "nope"')
}, 30_000)

test('past the time limit: a 503, and the next ask gets a new thread', async () => {
  const late = recommendOffThread('rules-v2', input, 1)
  await expect(late).rejects.toBeInstanceOf(ServiceUnavailableError)
  await expect(late).rejects.toMatchObject({ status: 503, code: 'SUGGESTIONS_UNAVAILABLE' })
  expect(await recommendOffThread('rules-v2', input)).toEqual(scoredRecommender.recommend(input))
}, 30_000)

test('answer: the rooms, or why not, never a throw', () => {
  expect(answer({ id: 1, recommender: 'rules-v2', input })).toEqual({
    id: 1,
    rooms: scoredRecommender.recommend(input),
  })
  expect(answer({ id: 2, recommender: 'nope', input })).toEqual({
    id: 2,
    error: 'No recommender "nope"',
  })
  const broken: Recommender = {
    name: 'broken',
    recommend: () => {
      throw new Error('bad scene')
    },
  }
  const odd: Recommender = {
    name: 'odd',
    recommend: () => {
      throw 'not an error'
    },
  }
  RECOMMENDERS.broken = broken
  RECOMMENDERS.odd = odd
  try {
    expect(answer({ id: 3, recommender: 'broken', input })).toEqual({ id: 3, error: 'bad scene' })
    expect(answer({ id: 4, recommender: 'odd', input })).toEqual({ id: 4, error: 'not an error' })
  } finally {
    delete RECOMMENDERS.broken
    delete RECOMMENDERS.odd
  }
})
