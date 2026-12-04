import { afterEach, expect, test } from 'vitest'
import { env } from '../../config/env'
import { getRecommender } from './index'

const was = env.RECOMMENDER
afterEach(() => {
  env.RECOMMENDER = was
})

test('rules-v2 by default (P6.4), rules-v1 when asked, the default for an unknown name', () => {
  env.RECOMMENDER = undefined
  expect(getRecommender().name).toBe('rules-v2')
  env.RECOMMENDER = 'rules-v1'
  expect(getRecommender().name).toBe('rules-v1')
  env.RECOMMENDER = 'rules-v2'
  expect(getRecommender().name).toBe('rules-v2')
  env.RECOMMENDER = 'nope'
  expect(getRecommender().name).toBe('rules-v2')
})
