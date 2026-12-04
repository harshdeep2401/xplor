// The AI editor (P8): turn a request into one checked intent. The model
// proposes; intent.ts checks; P8.1 resolves the intent into home commands.
import { env } from '../../config/env'
import { checkIntent, INTENT_JSON_SCHEMA, type Intent } from './intent'
import { buildMessages, repairMessages } from './prompt'
import { openAiCompatible, type LlmProvider } from './provider'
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

// Ask once; when the answer can't be used, say why and ask once more.
// Provider errors (unreachable, rate-limited) are thrown to the caller.
export async function askForIntent(
  provider: LlmProvider,
  summary: HomeSummary,
  request: string,
): Promise<IntentAnswer> {
  const known = knownRefs(summary)
  const messages = buildMessages(summary.text, request)
  const first = await provider.complete(messages, { schema: INTENT_JSON_SCHEMA })
  const checked = checkIntent(first.text, known)
  if (checked.ok) return { intent: checked.intent, problems: [], attempts: 1, ms: first.ms }

  const second = await provider.complete(repairMessages(messages, first.text, checked.problem), {
    schema: INTENT_JSON_SCHEMA,
  })
  const rechecked = checkIntent(second.text, known)
  const ms = first.ms + second.ms
  return rechecked.ok
    ? { intent: rechecked.intent, problems: [checked.problem], attempts: 2, ms }
    : { intent: null, problems: [checked.problem, rechecked.problem], attempts: 2, ms }
}
