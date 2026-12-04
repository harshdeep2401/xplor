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

// The last resort (P8.4, the user's choice 2026-12-04): the GPU PC's model
// (Ollama), asked only when the hosted ones are not available or out of time.
// null without a main model or without LLM_LOCAL_BASE_URL / LLM_LOCAL_MODEL.
export function getLocalProvider(source = env): LlmProvider | null {
  if (!getAssistantProvider(source) || !source.LLM_LOCAL_BASE_URL || !source.LLM_LOCAL_MODEL) {
    return null
  }
  return openAiCompatible({
    baseUrl: source.LLM_LOCAL_BASE_URL,
    model: source.LLM_LOCAL_MODEL,
    apiKey: source.LLM_LOCAL_API_KEY,
    responseFormat: source.LLM_RESPONSE_FORMAT,
    keepAlive: source.LLM_LOCAL_KEEP_ALIVE,
    reasoningEffort: source.LLM_LOCAL_REASONING_EFFORT,
    timeoutMs: source.LLM_TIMEOUT_MS,
  })
}

export interface AssistantModels {
  main: LlmProvider
  fallback?: LlmProvider
  local?: LlmProvider
  // With a local model: the part of the budget kept for it.
  localReserveMs?: number
}

export function getAssistantModels(source = env): AssistantModels | null {
  const main = getAssistantProvider(source)
  if (!main) return null
  const models: AssistantModels = { main }
  const fallback = getFallbackProvider(source)
  if (fallback) models.fallback = fallback
  const local = getLocalProvider(source)
  if (local) {
    models.local = local
    models.localReserveMs = source.LLM_LOCAL_RESERVE_MS
  }
  return models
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

// With a fallback, the main model may use this share of the hosted models'
// time, so one that hangs still leaves the fallback time to answer.
export const MAIN_BUDGET_SHARE = 0.6

// A model passed over because it was not available.
export interface ModelFailure {
  model: string
  error: LlmUnavailableError
}

export interface ModelsAnswer extends IntentAnswer {
  // The model that answered (its provider name).
  model: string
  // The models asked before it, and why they didn't answer.
  passedOver: ModelFailure[]
}

// When each model must have answered, in ms from the start of the request
// (undefined = its own timeout): the hosted models share the budget less the
// local model's reserve (the main one MAIN_BUDGET_SHARE of it when there is a
// fallback), the local model has until the end.
export function modelDeadlines(
  models: AssistantModels,
  budgetMs?: number,
): { provider: LlmProvider; deadline?: number }[] {
  const { main, fallback, local } = models
  if (budgetMs === undefined) {
    return [main, fallback, local].filter((p) => p !== undefined).map((provider) => ({ provider }))
  }
  const hosted = local ? budgetMs - (models.localReserveMs ?? 0) : budgetMs
  const steps: { provider: LlmProvider; deadline?: number }[] = [
    { provider: main, deadline: fallback ? Math.round(hosted * MAIN_BUDGET_SHARE) : hosted },
  ]
  if (fallback) steps.push({ provider: fallback, deadline: hosted })
  if (local) steps.push({ provider: local, deadline: budgetMs })
  return steps
}

// askForIntent on the main model; when it is not available, on the fallback,
// then on the local model, each until its deadline (one conversation, one
// model: the repair goes to the model that gave the first answer). A model
// after the main one with under MIN_REPAIR_MS left is not asked. Only "not available" passes a
// request on, never an unusable answer or another error. None answered: the
// one model's error, or ModelsUnavailableError with all of them.
export async function askModels(
  models: AssistantModels,
  summary: HomeSummary,
  request: string,
  budgetMs?: number,
): Promise<ModelsAnswer> {
  const started = performance.now()
  const passedOver: ModelFailure[] = []
  for (const [i, { provider, deadline }] of modelDeadlines(models, budgetMs).entries()) {
    let left: number | undefined
    if (deadline !== undefined) {
      left = Math.round(deadline - (performance.now() - started))
      // The main model is always asked; the next ones only with time to answer.
      if (i > 0 && left < MIN_REPAIR_MS) continue
    }
    try {
      const answer = await askForIntent(provider, summary, request, left)
      return { ...answer, model: provider.name, passedOver }
    } catch (error) {
      if (!(error instanceof LlmUnavailableError)) throw error
      passedOver.push({ model: provider.name, error })
    }
  }
  if (passedOver.length === 1) throw passedOver[0].error
  if (passedOver.length === 0) throw new LlmUnavailableError('No time was left to ask a model.')
  throw new ModelsUnavailableError(passedOver)
}

// No model was available: the last one's message and status, all failures kept.
export class ModelsUnavailableError extends LlmUnavailableError {
  constructor(readonly failures: ModelFailure[]) {
    const last = failures[failures.length - 1].error
    super(last.message, last.status, { cause: last })
    this.name = 'ModelsUnavailableError'
  }
}

// Load the local model before anyone needs it (Ollama loads on the first
// request; with keep_alive -1 it then stays), and again now and then in case
// the PC restarted. Best effort: a failure is only logged.
export const WARM_EVERY_MS = 15 * 60_000
export function keepLocalModelWarm(
  models: AssistantModels | null,
  log: (error: LlmUnavailableError | Error) => void,
): (() => void) | null {
  const local = models?.local
  if (!local) return null
  const warm = () => {
    local
      .complete([{ role: 'user', content: 'Reply with {}' }], { timeoutMs: 120_000 })
      .catch((error: Error) => log(error))
  }
  warm()
  const timer = setInterval(warm, WARM_EVERY_MS)
  timer.unref()
  return () => clearInterval(timer)
}
