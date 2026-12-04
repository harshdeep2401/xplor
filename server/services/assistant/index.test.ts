import { test } from 'vitest'
import assert from 'node:assert/strict'
import { env } from '../../config/env'
import { home, room4x3, sofa } from '../../../shared/home/src/fixtures/home'
import { askForIntent, getAssistantProvider, summarizeHome, type LlmProvider } from '.'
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
