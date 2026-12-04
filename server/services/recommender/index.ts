import { env } from '../../config/env'
import type { Recommender } from './types'
import { DEFAULT_RECOMMENDER, RECOMMENDERS } from './registry'

export * from './types'
export { DEFAULT_RECOMMENDER } from './registry'
export { recommendOffThread } from './thread'

// The active recommender: RECOMMENDER names one, else the default (rules-v2).
export function getRecommender(): Recommender {
  return RECOMMENDERS[env.RECOMMENDER ?? ''] ?? DEFAULT_RECOMMENDER
}
