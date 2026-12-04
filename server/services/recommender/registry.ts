import type { RecommendInput, Recommender, RoomSuggestions } from './types'
import { ruleBasedRecommender } from './ruleBased'
import { scoredRecommender } from './scoredPlacement'

// Every recommender by name. Rules today; a learned model plugs in here by
// implementing Recommender (the API and the editor don't change). No config
// here: the suggestions thread (thread.ts) loads it too.
export const RECOMMENDERS: Record<string, Recommender> = {
  [ruleBasedRecommender.name]: ruleBasedRecommender,
  [scoredRecommender.name]: scoredRecommender,
}

// rules-v2 (scored placement) is the default since P6.4, when it beat rules-v1
// on the suggestions eval (the user's answer); RECOMMENDER=rules-v1 brings v1
// back for comparison.
export const DEFAULT_RECOMMENDER = scoredRecommender

// What the suggestions thread is asked, and what it answers (thread.ts).
export interface ThreadAsk {
  id: number
  recommender: string
  input: RecommendInput
}
export type ThreadAnswer = { id: number; rooms: RoomSuggestions[] } | { id: number; error: string }

// One ask, answered: the rooms, or why not (never throws).
export function answer(ask: ThreadAsk): ThreadAnswer {
  const recommender = RECOMMENDERS[ask.recommender]
  if (!recommender) return { id: ask.id, error: `No recommender "${ask.recommender}"` }
  try {
    return { id: ask.id, rooms: recommender.recommend(ask.input) }
  } catch (err) {
    return { id: ask.id, error: err instanceof Error ? err.message : String(err) }
  }
}
