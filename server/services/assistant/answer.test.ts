import { test } from 'vitest'
import assert from 'node:assert/strict'
import { applyHomeCommand } from '@xplor/home'
import { EVAL_HOMES } from '../../scripts/assistantEvalHomes'
import { answerRequest, UNCLEAR_REPLY } from './answer'
import type { ChatMessage } from './prompt'
import { LlmUnavailableError, type LlmProvider } from './provider'

const flat = EVAL_HOMES.flat
const level = flat.levels[0]
const idOf = (name: string) => level.items.find((i) => i.name === name)!.id

// A model that answers these in turn and records what it was asked.
function scripted(...answers: string[]) {
  const asked: ChatMessage[][] = []
  const provider: LlmProvider = {
    name: 'scripted',
    async complete(messages) {
      asked.push(messages)
      return { text: answers[asked.length - 1], ms: 7 }
    },
  }
  return { provider, models: { main: provider }, asked }
}

test('a change: one command the home accepts, and the facts for the log', async () => {
  const { provider } = scripted('{"action":"delete","item":"i7","reply":"Removing the plant."}')
  const { answer, facts } = await answerRequest({ main: provider }, [], {
    home: flat,
    message: 'remove the plant',
  })
  assert.equal(answer.kind, 'change')
  if (answer.kind !== 'change') return
  assert.equal(answer.reply, 'Removing the plant.')
  const applied = applyHomeCommand(flat, answer.command)
  assert.ok(applied.ok)
  if (!applied.ok) return
  assert.ok(!applied.doc.levels[0].items.some((i) => i.id === idOf('Plant')))
  assert.equal(facts.action, 'delete')
  assert.equal(facts.attempts, 1)
  assert.equal(facts.model, 'scripted')
  assert.deepEqual(facts.passedOver, [])
  assert.equal(facts.modelMs, 7)
  assert.ok(facts.resolveMs >= 0)
})

test('the selection is shown to the model, so "this" means it', async () => {
  const { provider, asked } = scripted('{"action":"delete","item":"i5","reply":"Removing it."}')
  await answerRequest({ main: provider }, [], {
    home: flat,
    message: 'remove this',
    selectedItemId: idOf('Armchair'),
  })
  assert.match(asked[0][1].content, /Selected: i5/)
})

test('a room to open the suggestions for, with its levelRooms id', async () => {
  const { provider } = scripted('{"action":"suggest","room":"r5","reply":"Here are ideas."}')
  const { answer } = await answerRequest({ main: provider }, [], {
    home: flat,
    message: 'ideas for bedroom',
  })
  assert.equal(answer.kind, 'suggest')
})

test("the model's own refusal is passed on; an unusable answer gets the server's sentence", async () => {
  const none = await answerRequest(
    scripted('{"action":"none","reply":"I can only change furniture and rooms."}').models,
    [],
    { home: flat, message: 'what is the weather' },
  )
  assert.deepEqual(none.answer, {
    kind: 'refuse',
    reason: 'model',
    reply: 'I can only change furniture and rooms.',
  })

  const unclear = await answerRequest(scripted('nope', 'still nope').models, [], {
    home: flat,
    message: 'blorp',
  })
  assert.deepEqual(unclear.answer, { kind: 'refuse', reason: 'unclear', reply: UNCLEAR_REPLY })
  assert.equal(unclear.facts.action, null)
  assert.equal(unclear.facts.attempts, 2)
})

test('a model that is down is thrown to the caller', async () => {
  const down: LlmProvider = {
    name: 'down',
    complete: () => Promise.reject(new LlmUnavailableError('The model could not be reached.')),
  }
  await assert.rejects(
    answerRequest({ main: down }, [], { home: flat, message: 'remove the plant' }),
    LlmUnavailableError,
  )
})

test('the main model down: the fallback answers, and the facts say why', async () => {
  const failure = new LlmUnavailableError('The model answered 503: high demand', 503)
  const down: LlmProvider = { name: 'main', complete: () => Promise.reject(failure) }
  const { provider: fallback } = scripted(
    '{"action":"delete","item":"i7","reply":"Removing the plant."}',
  )
  const { answer, facts } = await answerRequest({ main: down, fallback }, [], {
    home: flat,
    message: 'remove the plant',
  })
  assert.equal(answer.kind, 'change')
  assert.equal(facts.model, 'scripted')
  assert.deepEqual(facts.passedOver, [{ model: 'main', error: failure }])
})
