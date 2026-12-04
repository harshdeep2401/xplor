import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  LlmRateLimitedError,
  LlmUnavailableError,
  openAiCompatible,
  type OpenAiCompatibleConfig,
} from './provider'

const messages = [{ role: 'user' as const, content: 'hi' }]
const reply = (content: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), init)

// A fetch that records what it was sent and answers with `answer`.
function fake(answer: () => Response | Promise<Response>) {
  const sent: { url: string; init: RequestInit }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return answer()
  }) as unknown as typeof fetch
  return { sent, fetchImpl }
}

const provider = (fetchImpl: typeof fetch, extra: Partial<OpenAiCompatibleConfig> = {}) =>
  openAiCompatible({ baseUrl: 'http://llm.test/v1/', model: 'small', fetchImpl, ...extra })

test('asks the chat-completions endpoint for JSON following the schema', async () => {
  const { sent, fetchImpl } = fake(() => reply('{"a":1}'))
  const llm = provider(fetchImpl, { apiKey: 'secret', reasoningEffort: 'none' })
  assert.equal(llm.name, 'openai-compatible small')
  const answer = await llm.complete(messages, { schema: { type: 'object' } })
  assert.equal(answer.text, '{"a":1}')
  assert.ok(answer.ms >= 0)
  assert.equal(sent[0].url, 'http://llm.test/v1/chat/completions')
  const headers = sent[0].init.headers as Record<string, string>
  assert.equal(headers.Authorization, 'Bearer secret')
  assert.deepEqual(JSON.parse(sent[0].init.body as string), {
    model: 'small',
    messages,
    temperature: 0,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'intent', schema: { type: 'object' } },
    },
    reasoning_effort: 'none',
  })
})

test('json_object and none formats; no key, no Authorization', async () => {
  const { sent, fetchImpl } = fake(() => reply('{}'))
  await provider(fetchImpl, { responseFormat: 'json_object' }).complete(messages, { schema: {} })
  await provider(fetchImpl).complete(messages)
  await provider(fetchImpl, { responseFormat: 'none' }).complete(messages, { schema: {} })
  const bodies = sent.map((s) => JSON.parse(s.init.body as string) as Record<string, unknown>)
  assert.deepEqual(bodies[0].response_format, { type: 'json_object' })
  assert.deepEqual(bodies[1].response_format, { type: 'json_object' })
  assert.equal(bodies[2].response_format, undefined)
  assert.equal((sent[0].init.headers as Record<string, string>).Authorization, undefined)
})

test('a rate limit says when to retry', async () => {
  const limited = fake(() => new Response('', { status: 429, headers: { 'retry-after': '7' } }))
  const error = await provider(limited.fetchImpl)
    .complete(messages)
    .catch((e: unknown) => e)
  assert.ok(error instanceof LlmRateLimitedError)
  assert.equal(error.retryAfterMs, 7000)
  assert.equal(error.status, 429)
  const bare = fake(() => new Response('', { status: 429 }))
  const noHint = await provider(bare.fetchImpl)
    .complete(messages)
    .catch((e: unknown) => e)
  assert.equal((noHint as LlmRateLimitedError).retryAfterMs, undefined)
})

test('errors, unreachable servers, timeouts and empty answers make it unavailable', async () => {
  const failures: [() => Response | Promise<Response>, RegExp][] = [
    [() => new Response('model not found', { status: 404 }), /answered 404: model not found/],
    [() => Promise.reject(new TypeError('fetch failed')), /could not be reached/],
    [() => Promise.reject(new DOMException('slow', 'TimeoutError')), /took too long/],
    [() => reply(null), /without text/],
    [() => new Response('not json'), /without text/],
  ]
  for (const [answer, message] of failures) {
    const { fetchImpl } = fake(answer)
    const error = await provider(fetchImpl)
      .complete(messages)
      .catch((e: unknown) => e)
    assert.ok(error instanceof LlmUnavailableError)
    assert.match(error.message, message)
  }
})

test('the request is cut off after the timeout', async () => {
  const { fetchImpl } = fake(() => reply('{}'))
  let signal: AbortSignal | undefined
  const watching = (async (url: string, init: RequestInit) => {
    signal = init.signal ?? undefined
    return fetchImpl(url, init)
  }) as unknown as typeof fetch
  await provider(watching, { timeoutMs: 5 }).complete(messages)
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(signal?.aborted, true)
})
