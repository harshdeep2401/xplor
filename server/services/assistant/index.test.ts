import { test } from 'vitest'
import assert from 'node:assert/strict'
import { env } from '../../config/env'
import { home, room4x3, sofa } from '../../../shared/home/src/fixtures/home'
import {
  askForIntent,
  askModels,
  getAssistantModels,
  getAssistantProvider,
  getFallbackProvider,
  getLocalProvider,
  keepLocalModelWarm,
  LlmRateLimitedError,
  LlmUnavailableError,
  MAIN_BUDGET_SHARE,
  MIN_REPAIR_MS,
  modelDeadlines,
  ModelsUnavailableError,
  summarizeHome,
  type LlmProvider,
} from '.'
import type { ChatMessage } from './prompt'

// A model that gives these answers in turn and records what it was asked.
function scripted(...answers: string[]) {
  const asked: ChatMessage[][] = []
  const provider: LlmProvider = {
    name: 'scripted',
    async complete(messages) {
      asked.push(messages)
      return { text: answers[asked.length - 1], ms: 10 }
    },
  }
  return { provider, asked }
}

const summary = summarizeHome(home({ walls: room4x3(), items: [sofa('s1', 2, 1.5)] }))

test('off unless both the address and the model are set', () => {
  assert.equal(
    getAssistantProvider({ ...env, LLM_BASE_URL: undefined, LLM_MODEL: undefined }),
    null,
  )
  assert.equal(
    getAssistantProvider({ ...env, LLM_BASE_URL: 'http://x.test/v1', LLM_MODEL: undefined }),
    null,
  )
  const on = getAssistantProvider({ ...env, LLM_BASE_URL: 'http://x.test/v1', LLM_MODEL: 'qwen' })
  assert.equal(on?.name, 'openai-compatible qwen')
})

test('a good first answer is used as it is', async () => {
  const { provider, asked } = scripted(
    '{"action":"delete","item":"i1","reply":"Removing the sofa."}',
  )
  const answer = await askForIntent(provider, summary, 'remove the sofa')
  assert.deepEqual(answer, {
    intent: { action: 'delete', item: 'i1', reply: 'Removing the sofa.' },
    problems: [],
    attempts: 1,
    ms: 10,
  })
  assert.equal(asked[0][0].role, 'system')
  assert.match(asked[0][1].content, /i1 Sofa[\s\S]*The user says: remove the sofa$/)
})

test('a bad answer is repaired once, saying what was wrong', async () => {
  const { provider, asked } = scripted(
    '{"action":"delete","item":"i7","reply":"x"}',
    '{"action":"delete","item":"i1","reply":"Removing the sofa."}',
  )
  const answer = await askForIntent(provider, summary, 'remove the sofa')
  assert.equal(answer.attempts, 2)
  assert.equal(answer.ms, 20)
  assert.deepEqual(answer.problems, ['There is no item "i7" in this home.'])
  assert.equal(answer.intent?.item, 'i1')
  const repair = asked[1]
  assert.equal(repair.length, 4)
  assert.deepEqual(repair[2], {
    role: 'assistant',
    content: '{"action":"delete","item":"i7","reply":"x"}',
  })
  assert.match(repair[3].content, /can't be used: There is no item "i7"/)
})

test('no intent when the repair fails too', async () => {
  const { provider } = scripted('nope', '{"action":"add","reply":"x"}')
  const answer = await askForIntent(provider, summary, 'add something')
  assert.equal(answer.intent, null)
  assert.deepEqual(answer.problems, ['The answer is not valid JSON.', '"add" needs "what".'])
})

// A model that takes `ms` (of real time) per answer and records each timeout it was given.
function slow(ms: number, ...answers: string[]) {
  const timeouts: (number | undefined)[] = []
  const provider: LlmProvider = {
    name: 'slow',
    async complete(_messages, options) {
      timeouts.push(options?.timeoutMs)
      await new Promise((done) => setTimeout(done, ms))
      return { text: answers[timeouts.length - 1], ms }
    },
  }
  return { provider, timeouts }
}

test('a budget: the first question gets all of it, the repair what is left', async () => {
  const { provider, timeouts } = slow(
    50,
    'nope',
    '{"action":"delete","item":"i1","reply":"Removing the sofa."}',
  )
  const answer = await askForIntent(provider, summary, 'remove the sofa', 5000)
  assert.equal(answer.intent?.action, 'delete')
  assert.equal(timeouts[0], 5000)
  assert.ok(timeouts[1]! <= 4950 && timeouts[1]! > 4000, `repair got ${timeouts[1]} ms`)
})

test('no time left for a repair: no intent, and the model is not asked again', async () => {
  const { provider, timeouts } = slow(MIN_REPAIR_MS / 2 + 50, 'nope', 'never asked')
  const answer = await askForIntent(provider, summary, 'remove the sofa', MIN_REPAIR_MS)
  assert.equal(answer.intent, null)
  assert.equal(answer.attempts, 1)
  assert.equal(timeouts.length, 1)
})

const on = { ...env, LLM_BASE_URL: 'http://x.test/v1', LLM_MODEL: 'main-lite' }

test('the fallback: only with a main model and LLM_FALLBACK_MODEL', () => {
  assert.equal(getFallbackProvider({ ...on, LLM_FALLBACK_MODEL: undefined }), null)
  assert.equal(
    getFallbackProvider({ ...env, LLM_BASE_URL: undefined, LLM_FALLBACK_MODEL: 'other-lite' }),
    null,
  )
  const both = getAssistantModels({ ...on, LLM_FALLBACK_MODEL: 'other-lite' })
  assert.equal(both?.main.name, 'openai-compatible main-lite')
  assert.equal(both?.fallback?.name, 'openai-compatible other-lite')
  assert.equal(getAssistantModels({ ...on, LLM_FALLBACK_MODEL: undefined })?.fallback, undefined)
})

test("the fallback uses the main model's address and key unless its own are set", async () => {
  const calls: { url: string; auth: string | null }[] = []
  const fetchSpy = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: new Headers(init.headers).get('authorization') })
    return new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }))
  }) as unknown as typeof fetch
  const realFetch = globalThis.fetch
  globalThis.fetch = fetchSpy
  try {
    const shared = { ...on, LLM_API_KEY: 'k1', LLM_FALLBACK_MODEL: 'other-lite' }
    await getFallbackProvider(shared)!.complete([])
    await getFallbackProvider({
      ...shared,
      LLM_FALLBACK_BASE_URL: 'http://y.test/v1',
      LLM_FALLBACK_API_KEY: 'k2',
    })!.complete([])
  } finally {
    globalThis.fetch = realFetch
  }
  assert.deepEqual(calls, [
    { url: 'http://x.test/v1/chat/completions', auth: 'Bearer k1' },
    { url: 'http://y.test/v1/chat/completions', auth: 'Bearer k2' },
  ])
})

const failing = (name: string, error: Error): LlmProvider => ({
  name,
  complete: () => Promise.reject(error),
})
const deleteSofa = '{"action":"delete","item":"i1","reply":"Removing the sofa."}'

test('askModels: the main model answers, the fallback is never asked', async () => {
  const main = slow(0, deleteSofa)
  const fallback = slow(0, deleteSofa)
  const answer = await askModels(
    { main: main.provider, fallback: fallback.provider },
    summary,
    'remove the sofa',
    10_000,
  )
  assert.equal(answer.intent?.action, 'delete')
  assert.deepEqual(answer.passedOver, [])
  assert.deepEqual(main.timeouts, [10_000 * MAIN_BUDGET_SHARE])
  assert.equal(fallback.timeouts.length, 0)
})

test('askModels: the main model not available, the fallback answers in what is left', async () => {
  const busy = new LlmRateLimitedError()
  const fallback = slow(0, 'nope', deleteSofa)
  const answer = await askModels(
    { main: failing('main', busy), fallback: fallback.provider },
    summary,
    'remove the sofa',
    10_000,
  )
  assert.equal(answer.intent?.action, 'delete')
  assert.equal(answer.model, 'slow')
  assert.deepEqual(answer.passedOver, [{ model: 'main', error: busy }])
  // The repair goes to the fallback too: one conversation, one model.
  assert.equal(fallback.timeouts.length, 2)
  assert.ok(fallback.timeouts[0]! > 9000, `fallback got ${fallback.timeouts[0]} ms`)
})

test('askModels: an unusable answer is not a reason for the fallback', async () => {
  const fallback = slow(0, deleteSofa)
  const answer = await askModels(
    { main: scripted('nope', 'still nope').provider, fallback: fallback.provider },
    summary,
    'remove the sofa',
  )
  assert.equal(answer.intent, null)
  assert.equal(fallback.timeouts.length, 0)
})

test('askModels: both down, or no fallback: the error is thrown', async () => {
  const mainError = new LlmUnavailableError('The model could not be reached.')
  const fallbackError = new LlmUnavailableError('The model answered 503: busy', 503)
  await assert.rejects(
    askModels(
      { main: failing('main', mainError), fallback: failing('fb', fallbackError) },
      summary,
      'x',
    ),
    (error: unknown) =>
      error instanceof ModelsUnavailableError &&
      error.failures[0].error === mainError &&
      error.failures[1].error === fallbackError &&
      error.status === 503,
  )
  await assert.rejects(
    askModels({ main: failing('main', mainError) }, summary, 'x'),
    (e) => e === mainError,
  )
  // Anything else (a bug, not the model) is never retried on the fallback.
  const bug = new TypeError('bug')
  const fallback = slow(0, deleteSofa)
  await assert.rejects(
    askModels({ main: failing('main', bug), fallback: fallback.provider }, summary, 'x'),
    (e) => e === bug,
  )
  assert.equal(fallback.timeouts.length, 0)
})

test('askModels: a main model that hangs leaves the fallback time; none left: thrown', async () => {
  const hang = slow(300)
  const timedOut: LlmProvider = {
    name: 'hang',
    async complete(messages, options) {
      await hang.provider.complete(messages, options)
      throw new LlmUnavailableError('The model took too long to answer.')
    },
  }
  const fallback = slow(0, deleteSofa)
  const answer = await askModels(
    { main: timedOut, fallback: fallback.provider },
    summary,
    'x',
    MIN_REPAIR_MS + 1000,
  )
  assert.equal(answer.intent?.action, 'delete')
  assert.ok(fallback.timeouts[0]! >= MIN_REPAIR_MS, `fallback got ${fallback.timeouts[0]} ms`)

  const tooSlow = slow(MIN_REPAIR_MS)
  const late: LlmProvider = {
    name: 'late',
    async complete(messages, options) {
      await tooSlow.provider.complete(messages, options)
      throw new LlmUnavailableError('The model took too long to answer.')
    },
  }
  const unused = slow(0, deleteSofa)
  await assert.rejects(
    askModels({ main: late, fallback: unused.provider }, summary, 'x', MIN_REPAIR_MS + 200),
    LlmUnavailableError,
  )
  assert.equal(unused.timeouts.length, 0)
})

test('the local model: only with a main model and both its address and name', () => {
  const local = { ...on, LLM_LOCAL_BASE_URL: 'http://pc.test/v1', LLM_LOCAL_MODEL: 'gemma4:26b' }
  assert.equal(getLocalProvider({ ...local, LLM_LOCAL_MODEL: undefined }), null)
  assert.equal(getLocalProvider({ ...local, LLM_BASE_URL: undefined }), null)
  const models = getAssistantModels({ ...local, LLM_LOCAL_RESERVE_MS: 7000 })
  assert.equal(models?.local?.name, 'openai-compatible gemma4:26b')
  assert.equal(models?.localReserveMs, 7000)
  assert.equal(getAssistantModels(on)?.local, undefined)
})

test("the local model is asked at its own address, with its key and Ollama's keep_alive", async () => {
  const sent: { url: string; auth: string | null; body: Record<string, unknown> }[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({
      url,
      auth: new Headers(init.headers).get('authorization'),
      body: JSON.parse(String(init.body)) as Record<string, unknown>,
    })
    return new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }))
  }) as typeof fetch
  try {
    const source = {
      ...on,
      LLM_API_KEY: 'gemini-key',
      LLM_LOCAL_BASE_URL: 'http://pc.test/v1',
      LLM_LOCAL_MODEL: 'gemma4:26b',
    }
    await getLocalProvider({
      ...source,
      LLM_LOCAL_API_KEY: 'pc-key',
      LLM_LOCAL_KEEP_ALIVE: '-1',
      LLM_LOCAL_REASONING_EFFORT: 'none',
    })!.complete([])
    await getLocalProvider({ ...source, LLM_LOCAL_KEEP_ALIVE: '30m' })!.complete([])
    await getLocalProvider(source)!.complete([])
  } finally {
    globalThis.fetch = realFetch
  }
  assert.equal(sent[0].url, 'http://pc.test/v1/chat/completions')
  assert.equal(sent[0].auth, 'Bearer pc-key')
  assert.equal(sent[0].body.keep_alive, -1)
  assert.equal(sent[0].body.model, 'gemma4:26b')
  assert.equal(sent[0].body.reasoning_effort, 'none')
  // Never the hosted model's key.
  assert.equal(sent[1].auth, null)
  assert.equal(sent[1].body.keep_alive, '30m')
  assert.equal('keep_alive' in sent[2].body, false)
})

test('modelDeadlines: the hosted models share the budget less the local reserve', () => {
  const [main, fallback, local] = [slow(0), slow(0), slow(0)].map((m) => m.provider)
  const at = (models: Parameters<typeof modelDeadlines>[0], budget?: number) =>
    modelDeadlines(models, budget).map((s) => s.deadline)
  assert.deepEqual(at({ main, fallback, local, localReserveMs: 8000 }, 30_000), [
    Math.round(22_000 * MAIN_BUDGET_SHARE),
    22_000,
    30_000,
  ])
  assert.deepEqual(at({ main, local, localReserveMs: 8000 }, 30_000), [22_000, 30_000])
  assert.deepEqual(at({ main, fallback }, 20_000), [12_000, 20_000])
  assert.deepEqual(at({ main, fallback, local }), [undefined, undefined, undefined])
})

test('askModels: both hosted models down, the local model answers in its reserve', async () => {
  const busy = new LlmRateLimitedError()
  const overloaded = new LlmUnavailableError('The model answered 503: high demand', 503)
  const local = slow(0, deleteSofa)
  const answer = await askModels(
    {
      main: failing('main', busy),
      fallback: failing('fb', overloaded),
      local: local.provider,
      localReserveMs: 4000,
    },
    summary,
    'remove the sofa',
    10_000,
  )
  assert.equal(answer.intent?.action, 'delete')
  assert.deepEqual(
    answer.passedOver.map((f) => f.model),
    ['main', 'fb'],
  )
  // Both failed at once, so it has nearly all the budget.
  assert.ok(local.timeouts[0]! > 9000, `local got ${local.timeouts[0]} ms`)
})

test('askModels: hosted models that hang still leave the local model its reserve', async () => {
  const hanging = (name: string, ms: number): LlmProvider => ({
    name,
    async complete(messages, options) {
      await slow(Math.min(ms, options?.timeoutMs ?? ms)).provider.complete(messages, options)
      throw new LlmUnavailableError('The model took too long to answer.')
    },
  })
  const local = slow(0, deleteSofa)
  const answer = await askModels(
    {
      main: hanging('main', 10_000),
      fallback: hanging('fb', 10_000),
      local: local.provider,
      localReserveMs: 1500,
    },
    summary,
    'x',
    2500,
  )
  assert.equal(answer.intent?.action, 'delete')
  // The main model hung for its 600 ms; the fallback had under 1 s left to its
  // deadline, so it was not asked; the local model got the rest (its reserve or more).
  assert.deepEqual(
    answer.passedOver.map((f) => f.model),
    ['main'],
  )
  assert.ok(local.timeouts[0]! >= 1500 - 50, `local got ${local.timeouts[0]} ms`)
  assert.ok(local.timeouts[0]! <= 2500 - 600 + 50, `local got ${local.timeouts[0]} ms`)

  // All three down: every failure is kept.
  const down = new LlmUnavailableError('The model could not be reached.')
  await assert.rejects(
    askModels(
      {
        main: failing('main', new LlmRateLimitedError()),
        fallback: failing('fb', new LlmRateLimitedError()),
        local: failing('local', down),
        localReserveMs: 1500,
      },
      summary,
      'x',
      10_000,
    ),
    (e: unknown) =>
      e instanceof ModelsUnavailableError &&
      e.failures.map((f) => f.model).join() === 'main,fb,local' &&
      e.message === down.message,
  )
})

test('keepLocalModelWarm: asks the local model now and on a timer; nothing without one', async () => {
  assert.equal(
    keepLocalModelWarm({ main: slow(0).provider }, () => {}),
    null,
  )
  assert.equal(
    keepLocalModelWarm(null, () => {}),
    null,
  )
  const failure = new LlmUnavailableError('The model could not be reached.')
  const logged: Error[] = []
  const stop = keepLocalModelWarm(
    { main: slow(0).provider, local: failing('local', failure) },
    (e) => logged.push(e),
  )
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(logged, [failure])
  stop?.()
})
