// The AI editor's API (P8.2) with a scripted model in place of the configured
// one: nothing here reaches a real model. P8.2b: the fallback model.
import { applyHomeCommand, type HomeCommand } from '@xplor/home'
import { afterEach, describe, expect, test } from 'vitest'
import {
  LlmRateLimitedError,
  LlmUnavailableError,
  replaceAssistantModels,
  type LlmProvider,
} from '../../services/assistant'
import { UNCLEAR_REPLY } from '../../services/assistant/answer'
import { api, errorOf, planProject, signUp } from './helpers'

// A model that answers these in turn.
function scripted(...answers: string[]): LlmProvider {
  let asked = 0
  return {
    name: 'scripted',
    complete: async () => ({ text: answers[asked++], ms: 5 }),
  }
}

const failing = (error: Error): LlmProvider => ({
  name: 'failing',
  complete: () => Promise.reject(error),
})

// The main model alone, as the API is given it.
const only = (main: LlmProvider) => replaceAssistantModels({ main })

afterEach(() => replaceAssistantModels(undefined))

describe('POST /api/projects/:id/assistant', () => {
  test('a change from the library: one command the home accepts, the new piece to select', async () => {
    only(scripted('{"action":"add","what":"sofa","room":"r1","reply":"Adding a sofa."}'))
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/assistant`)
      .set(user.auth)
      .send({ home, message: '  add a sofa to the living room ' })
      .expect(200)
    expect(res.body).toMatchObject({ kind: 'change', reply: 'Adding a sofa.' })
    const applied = applyHomeCommand(home, res.body.command as HomeCommand)
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    const added = applied.doc.levels[0].items
    expect(added).toHaveLength(1)
    expect(added[0].id).toBe(res.body.select)
    expect(added[0].catalogId).toBeTruthy()

    // Nothing is stored: the editor applies and autosaves.
    const stored = await api().get(`/api/projects/${projectId}/document`).set(user.auth).expect(200)
    expect(stored.body.document.levels[0].items).toEqual([])
  })

  test("suggest, the model's refusal, and the server's sentence for an unusable answer", async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const ask = (message: string) =>
      api().post(`/api/projects/${projectId}/assistant`).set(user.auth).send({ home, message })

    only(scripted('{"action":"suggest","room":"r2","reply":"Here are ideas for the bedroom."}'))
    const suggest = await ask('ideas for the bedroom').expect(200)
    expect(suggest.body).toMatchObject({
      kind: 'suggest',
      reply: 'Here are ideas for the bedroom.',
    })
    expect(typeof suggest.body.roomId).toBe('string')

    only(scripted('{"action":"none","reply":"I can only change your home."}'))
    const none = await ask('tell me a joke').expect(200)
    expect(none.body).toEqual({
      kind: 'refuse',
      reason: 'model',
      reply: 'I can only change your home.',
    })

    only(scripted('not json', '{"action":"delete","item":"i99","reply":"x"}'))
    const unclear = await ask('blorp').expect(200)
    expect(unclear.body).toEqual({ kind: 'refuse', reason: 'unclear', reply: UNCLEAR_REPLY })
  })

  test('no model configured: 503 ASSISTANT_OFF', async () => {
    replaceAssistantModels(null)
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/assistant`)
      .set(user.auth)
      .send({ home, message: 'add a sofa' })
      .expect(503)
    expect(errorOf(res).code).toBe('ASSISTANT_OFF')
  })

  test('the model down, too slow or rate-limited: 503 ASSISTANT_UNAVAILABLE, said plainly', async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    for (const error of [
      new LlmUnavailableError('The model could not be reached.'),
      new LlmUnavailableError('The model took too long to answer.'),
      new LlmRateLimitedError(30_000),
    ]) {
      only(failing(error))
      const res = await api()
        .post(`/api/projects/${projectId}/assistant`)
        .set(user.auth)
        .send({ home, message: 'add a sofa' })
        .expect(503)
      expect(errorOf(res)).toEqual({
        code: 'ASSISTANT_UNAVAILABLE',
        message: expect.stringMatching(/^The assistant is not available right now\./),
      })
    }
  })

  test('the main model not available: the fallback answers; both down: 503', async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const ask = () =>
      api().post(`/api/projects/${projectId}/assistant`).set(user.auth).send({ home, message: 'x' })

    const busy = failing(new LlmUnavailableError('The model answered 503: high demand', 503))
    replaceAssistantModels({
      main: busy,
      fallback: scripted('{"action":"none","reply":"I can only change your home."}'),
    })
    const answered = await ask().expect(200)
    expect(answered.body).toEqual({
      kind: 'refuse',
      reason: 'model',
      reply: 'I can only change your home.',
    })

    replaceAssistantModels({ main: busy, fallback: failing(new LlmRateLimitedError()) })
    const down = await ask().expect(503)
    expect(errorOf(down).code).toBe('ASSISTANT_UNAVAILABLE')
  })

  test('the body is checked; only the owner may ask; signed out is 401', async () => {
    only(scripted('{"action":"none","reply":"x"}'))
    const owner = await signUp()
    const { projectId, home } = await planProject(owner)
    const url = `/api/projects/${projectId}/assistant`

    const empty = await api().post(url).set(owner.auth).send({ home, message: '   ' }).expect(400)
    expect(errorOf(empty).code).toBe('VALIDATION_FAILED')
    await api()
      .post(url)
      .set(owner.auth)
      .send({ home, message: 'x'.repeat(501) })
      .expect(400)
    await api().post(url).set(owner.auth).send({ message: 'add a sofa' }).expect(400)

    const other = await signUp('Someone Else')
    await api().post(url).set(other.auth).send({ home, message: 'add a sofa' }).expect(404)
    await api().post(url).send({ home, message: 'add a sofa' }).expect(401)
  })
})
