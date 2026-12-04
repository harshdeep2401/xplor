// The AI editor (P8): turn a request into one checked intent. The model
// proposes; intent.ts checks; P8.1 resolves the intent into home commands.
import { env } from '../../config/env'
import { checkIntent, INTENT_JSON_SCHEMA, type Intent } from './intent'
import { buildMessages, repairMessages } from './prompt'
import { LlmUnavailableError, openAiCompatible, type LlmProvider } from './provider'
import { knownRefs, type HomeSummary } from './summary'

export * from './intent'
export * from './provider'
export * from './summary'

// The configured model, or null when the assistant is switched off.
export function getAssistantProvider(source = env): LlmProvider | null {
  if (!source.LLM_BASE_URL || !source.LLM_MODEL) return null
  return openAiCompatible({
    baseUrl: source.LLM_BASE_URL,
    model: source.LLM_MODEL,
    apiKey: source.LLM_API_KEY,
    responseFormat: source.LLM_RESPONSE_FORMAT,
    reasoningEffort: source.LLM_REASONING_EFFORT,
    timeoutMs: source.LLM_TIMEOUT_MS,
  })
}

// The second model (P8.2b, the user's choice 2026-12-04), asked only when the
// main one is not available (unreachable, too slow, an error status, 429),
// never for an unusable answer. LLM_FALLBACK_MODEL names it; the address and
// key are the main model's unless LLM_FALLBACK_BASE_URL / _API_KEY say
// otherwise. null without a main model or without LLM_FALLBACK_MODEL.
export function getFallbackProvider(source = env): LlmProvider | null {
  if (!getAssistantProvider(source) || !source.LLM_FALLBACK_MODEL) return null
  return getAssistantProvider({
    ...source,
    LLM_BASE_URL: source.LLM_FALLBACK_BASE_URL ?? source.LLM_BASE_URL,
    LLM_MODEL: source.LLM_FALLBACK_MODEL,
    LLM_API_KEY: source.LLM_FALLBACK_API_KEY ?? source.LLM_API_KEY,
  })
}

export interface AssistantModels {
  main: LlmProvider
  fallback?: LlmProvider
}

export function getAssistantModels(source = env): AssistantModels | null {
  const main = getAssistantProvider(source)
  if (!main) return null
  const fallback = getFallbackProvider(source)
  return fallback ? { main, fallback } : { main }
}

// The models the API uses: the configured ones, unless a test put others in
// their place (undefined = back to the configuration, null = switched off).
let replacement: AssistantModels | null | undefined
export function replaceAssistantModels(models: AssistantModels | null | undefined) {
  replacement = models
}
export const assistantModels = (): AssistantModels | null =>
  replacement !== undefined ? replacement : getAssistantModels()

export interface IntentAnswer {
  // null when even the repaired answer could not be used.
  intent: Intent | null
  // Why the first answer (and, with no intent, the second) was refused.
  problems: string[]
  // 1, or 2 with a repair.
  attempts: number
  // Time spent waiting for the model.
  ms: number
}

// A repair is only asked for with at least this much of the budget left.
export const MIN_REPAIR_MS = 1000

// Ask once; when the answer can't be used, say why and ask once more.
// Provider errors (unreachable, rate-limited) are thrown to the caller.
// `budgetMs`: the most both questions may take together (the API's limit, so
// a slow model says "not available" in time); without it each question has
// the provider's own timeout.
export async function askForIntent(
  provider: LlmProvider,
  summary: HomeSummary,
  request: string,
  budgetMs?: number,
): Promise<IntentAnswer> {
  const known = knownRefs(summary)
  const messages = buildMessages(summary.text, request)
  const started = performance.now()
  const first = await provider.complete(messages, {
    schema: INTENT_JSON_SCHEMA,
    timeoutMs: budgetMs,
  })
  const checked = checkIntent(first.text, known)
  if (checked.ok) return { intent: checked.intent, problems: [], attempts: 1, ms: first.ms }

  let timeoutMs: number | undefined
  if (budgetMs !== undefined) {
    timeoutMs = Math.round(budgetMs - (performance.now() - started))
    // It answered, just not usefully, and there's no time to ask again.
    if (timeoutMs < MIN_REPAIR_MS) {
      return { intent: null, problems: [checked.problem], attempts: 1, ms: first.ms }
    }
  }
  const second = await provider.complete(repairMessages(messages, first.text, checked.problem), {
    schema: INTENT_JSON_SCHEMA,
    timeoutMs,
  })
  const rechecked = checkIntent(second.text, known)
  const ms = first.ms + second.ms
  return rechecked.ok
    ? { intent: rechecked.intent, problems: [checked.problem], attempts: 2, ms }
    : { intent: null, problems: [checked.problem, rechecked.problem], attempts: 2, ms }
}

// With a fallback, the main model may use this share of the budget, so one
// that hangs still leaves the fallback time to answer.
export const MAIN_BUDGET_SHARE = 0.6

export interface ModelsAnswer extends IntentAnswer {
  // The model that answered (its provider name).
  model: string
  // Why the main model was passed over, when the fallback answered.
  mainFailure?: LlmUnavailableError
}

// askForIntent on the main model; when it is not available, once more on the
// fallback with what is left of the budget (one conversation, one model: the
// repair goes to the model that gave the first answer). Without a fallback,
// or when the fallback is not available either, the error is thrown (the
// fallback's, the main one beside it in BothUnavailableError).
export async function askModels(
  models: AssistantModels,
  summary: HomeSummary,
  request: string,
  budgetMs?: number,
): Promise<ModelsAnswer> {
  const { main, fallback } = models
  const started = performance.now()
  const mainBudget =
    fallback && budgetMs !== undefined ? Math.round(budgetMs * MAIN_BUDGET_SHARE) : budgetMs
  try {
    const answer = await askForIntent(main, summary, request, mainBudget)
    return { ...answer, model: main.name }
  } catch (error) {
    if (!fallback || !(error instanceof LlmUnavailableError)) throw error
    let left: number | undefined
    if (budgetMs !== undefined) {
      left = Math.round(budgetMs - (performance.now() - started))
      if (left < MIN_REPAIR_MS) throw error
    }
    try {
      const answer = await askForIntent(fallback, summary, request, left)
      return { ...answer, model: fallback.name, mainFailure: error }
    } catch (fallbackError) {
      if (!(fallbackError instanceof LlmUnavailableError)) throw fallbackError
      throw new BothUnavailableError(error, fallbackError)
    }
  }
}

// Neither model is available: the fallback's message and status, both errors kept.
export class BothUnavailableError extends LlmUnavailableError {
  constructor(
    readonly main: LlmUnavailableError,
    readonly fallback: LlmUnavailableError,
  ) {
    super(fallback.message, fallback.status, { cause: fallback })
    this.name = 'BothUnavailableError'
  }
}
