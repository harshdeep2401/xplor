// The AI editor's model behind one interface (P8). One adapter speaks the
// OpenAI chat-completions API, which covers Gemini (its OpenAI-compatible
// endpoint), Ollama, llama.cpp server, vLLM, LM Studio, OpenRouter and Groq.
// Which one is server config (LLM_BASE_URL, LLM_MODEL, LLM_API_KEY, and the
// LLM_FALLBACK_ ones for the second model, index.ts): nothing is sent anywhere
// the configuration didn't name.
import type { ChatMessage } from './prompt'

export interface CompleteOptions {
  // A JSON Schema the answer must follow (when the provider can enforce one).
  schema?: Record<string, unknown>
  timeoutMs?: number
}

export interface Completion {
  text: string
  // Time to the full answer.
  ms: number
}

export interface LlmProvider {
  // "openai-compatible gemini-2.5-flash" (for logs and the eval; no secrets).
  readonly name: string
  complete(messages: ChatMessage[], options?: CompleteOptions): Promise<Completion>
}

// How to ask for JSON: a schema (most servers), any JSON object, or not at all
// (servers that support neither; the answer is still checked).
export type ResponseFormat = 'json_schema' | 'json_object' | 'none'

export interface OpenAiCompatibleConfig {
  // Up to the version, e.g. https://generativelanguage.googleapis.com/v1beta/openai
  // or http://localhost:11434/v1 (Ollama).
  baseUrl: string
  model: string
  apiKey?: string
  responseFormat?: ResponseFormat
  // OpenAI's reasoning_effort ("none", "low", ...), for models that think
  // before answering. Left out unless set.
  reasoningEffort?: string
  // Ollama's keep_alive ("-1" = stay loaded, "10m"...). Left out unless set.
  keepAlive?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

// The model can't be reached or answered with an error: the assistant is not
// available right now.
export class LlmUnavailableError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'LlmUnavailableError'
  }
}

// The provider's rate limit (HTTP 429). `retryAfterMs` when it said.
export class LlmRateLimitedError extends LlmUnavailableError {
  constructor(readonly retryAfterMs?: number) {
    super('The model is rate-limited.', 429)
    this.name = 'LlmRateLimitedError'
  }
}

const DEFAULT_TIMEOUT_MS = 20_000

export function openAiCompatible(config: OpenAiCompatibleConfig): LlmProvider {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const doFetch = config.fetchImpl ?? fetch
  const format = config.responseFormat ?? 'json_schema'
  return {
    name: `openai-compatible ${config.model}`,
    async complete(messages, options = {}) {
      const body: Record<string, unknown> = { model: config.model, messages, temperature: 0 }
      if (format === 'json_schema' && options.schema) {
        body.response_format = {
          type: 'json_schema',
          json_schema: { name: 'intent', schema: options.schema },
        }
      } else if (format !== 'none') {
        body.response_format = { type: 'json_object' }
      }
      if (config.reasoningEffort) body.reasoning_effort = config.reasoningEffort
      if (config.keepAlive) {
        // A number of seconds is sent as a number, a duration ("10m") as text.
        const seconds = Number(config.keepAlive)
        body.keep_alive = Number.isFinite(seconds) ? seconds : config.keepAlive
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`

      const started = performance.now()
      let response: Response
      try {
        response = await doFetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(options.timeoutMs ?? config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        })
      } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError'
        throw new LlmUnavailableError(
          timedOut ? 'The model took too long to answer.' : 'The model could not be reached.',
          undefined,
          { cause: error },
        )
      }
      if (response.status === 429) throw new LlmRateLimitedError(retryAfter(response))
      if (!response.ok) {
        // The body may echo the request; keep only its start, never the key.
        const detail = (await response.text().catch(() => '')).slice(0, 300)
        throw new LlmUnavailableError(
          `The model answered ${response.status}: ${detail}`,
          response.status,
        )
      }
      const data = (await response.json().catch(() => null)) as {
        choices?: { message?: { content?: unknown } }[]
      } | null
      const text = data?.choices?.[0]?.message?.content
      if (typeof text !== 'string') {
        throw new LlmUnavailableError('The model sent an answer without text.', response.status)
      }
      return { text, ms: Math.round(performance.now() - started) }
    },
  }
}

function retryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined
}
