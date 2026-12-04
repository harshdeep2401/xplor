// One request to the AI editor, start to end (P8.2): the home in short ids,
// the model's intent (askModels: one try and at most one repair, on the
// fallback model when the main one is not available), then the
// deterministic resolve into one checked command. Nothing is stored: the
// editor previews the change and applies it as one undo step, or discards it.
// Provider errors (unreachable, too slow, rate-limited; both models when
// there are two) are thrown: the caller
// answers "not available right now".
import type { HomeV1 } from '@xplor/home'
import type { CatalogItem } from '../recommender/types'
import { askModels, type AssistantModels, type LlmUnavailableError } from '.'
import type { Action } from './intent'
import { resolveIntent, type RefusalReason, type Resolution } from './resolve'
import { summarizeHome } from './summary'

export interface AssistantRequest {
  // The home as the editor shows it now (unsaved edits count).
  home: HomeV1
  message: string
  // What is selected in the editor (document ids), so "this" means it.
  selectedItemId?: string
  selectedRoomId?: string
}

// `unclear`: even the repaired answer could not be used.
export type AnswerRefusal = RefusalReason | 'unclear'

export type AssistantAnswer =
  Exclude<Resolution, { kind: 'refuse' }> | { kind: 'refuse'; reason: AnswerRefusal; reply: string }

// For the logs and the eval: what happened, never what the user typed.
export interface AnswerFacts {
  action: Action | null
  attempts: number
  // The model that answered, and why the main one didn't when that was the fallback.
  model: string
  mainFailure?: LlmUnavailableError
  modelMs: number
  resolveMs: number
}

export const UNCLEAR_REPLY =
  'Sorry, I didn\'t understand that. Try saying it another way, like "add a sofa to the living room".'

export async function answerRequest(
  models: AssistantModels,
  catalog: CatalogItem[],
  request: AssistantRequest,
  budgetMs?: number,
): Promise<{ answer: AssistantAnswer; facts: AnswerFacts }> {
  const summary = summarizeHome(request.home, {
    selectedItemId: request.selectedItemId,
    selectedRoomId: request.selectedRoomId,
  })
  const asked = await askModels(models, summary, request.message, budgetMs)
  const facts: AnswerFacts = {
    action: asked.intent?.action ?? null,
    attempts: asked.attempts,
    model: asked.model,
    mainFailure: asked.mainFailure,
    modelMs: asked.ms,
    resolveMs: 0,
  }
  if (!asked.intent) {
    return { answer: { kind: 'refuse', reason: 'unclear', reply: UNCLEAR_REPLY }, facts }
  }
  const started = performance.now()
  const answer = resolveIntent({ home: request.home, summary, intent: asked.intent, catalog })
  facts.resolveMs = Math.round(performance.now() - started)
  return { answer, facts }
}
