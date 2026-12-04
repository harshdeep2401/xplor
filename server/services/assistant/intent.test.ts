import { test } from 'vitest'
import assert from 'node:assert/strict'
import { checkIntent, INTENT_JSON_SCHEMA, ACTIONS, WHATS, type KnownRefs } from './intent'

const known: KnownRefs = {
  items: new Set(['i1', 'i2']),
  rooms: new Set(['r1']),
  openings: new Set(['o1']),
}
const check = (value: unknown) => checkIntent(JSON.stringify(value), known)
const problem = (value: unknown) => {
  const result = check(value)
  assert.equal(result.ok, false)
  return result.ok ? '' : result.problem
}

test('a complete intent passes, with null and empty fields dropped', () => {
  const result = check({
    action: 'add',
    what: 'sofa',
    room: 'r1',
    target: 'i1',
    relation: 'facing',
    item: null,
    name: '',
    reply: 'Adding a sofa facing the TV.',
  })
  assert.ok(result.ok)
  assert.deepEqual(result.intent, {
    action: 'add',
    what: 'sofa',
    room: 'r1',
    target: 'i1',
    relation: 'facing',
    reply: 'Adding a sofa facing the TV.',
  })
})

test('a fenced answer is read; anything else that is not JSON is refused', () => {
  const fenced = '```json\n{"action":"delete","item":"i2","reply":"Removing it."}\n```'
  assert.ok(checkIntent(fenced, known).ok)
  const thinking =
    '<thought>The user wants the TV gone.</thought>{"action":"delete","item":"i1","reply":"x"}'
  assert.ok(checkIntent(thinking, known).ok)
  assert.ok(checkIntent(' <think>\nhmm\n</think>\n{"action":"none","reply":"x"}', known).ok)
  const result = checkIntent('Sure! I will add a sofa.', known)
  assert.deepEqual(result, { ok: false, problem: 'The answer is not valid JSON.' })
})

test('wrong values are named by field', () => {
  assert.match(problem({ action: 'paint', reply: 'x' }), /^"action": /)
  assert.match(problem({ action: 'add', what: 'piano', reply: 'x' }), /^"what": /)
  assert.match(problem({ action: 'recolor', item: 'i1', color: 'blue', reply: 'x' }), /#rrggbb/)
  assert.match(problem({ action: 'none' }), /"reply"/)
})

test('each action names what it needs', () => {
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ action: 'add' }, /"add" needs "what"/],
    [{ action: 'add', what: 'rug', target: 'i1' }, /needs a "relation"/],
    [{ action: 'move' }, /"move" needs "item"/],
    [{ action: 'move', item: 'i1' }, /"room" or "target"/],
    [{ action: 'move', item: 'i1', target: 'o1' }, /needs a "relation"/],
    [{ action: 'rotate' }, /"rotate" needs "item"/],
    [{ action: 'rotate', item: 'i1' }, /"degrees" or "target"/],
    [{ action: 'delete' }, /"delete" needs "item"/],
    [{ action: 'recolor' }, /"recolor" needs "item"/],
    [{ action: 'recolor', item: 'i1' }, /"color"/],
    [{ action: 'restyle' }, /"style"/],
    [{ action: 'renameRoom' }, /"room"/],
    [{ action: 'renameRoom', room: 'r1' }, /"name"/],
    [{ action: 'suggest' }, /"room"/],
  ]
  for (const [intent, expected] of cases) {
    assert.match(problem({ ...intent, reply: 'x' }), expected, JSON.stringify(intent))
  }
  const ok = [
    { action: 'move', item: 'i1', room: 'r1' },
    { action: 'rotate', item: 'i1', degrees: -90 },
    { action: 'rotate', item: 'i1', target: 'i2', relation: 'facing' },
    { action: 'recolor', item: 'i1', color: '#3366cc' },
    { action: 'restyle', style: 'classic' },
    { action: 'renameRoom', room: 'r1', name: 'Study' },
    { action: 'suggest', room: 'r1' },
    { action: 'none' },
  ]
  for (const intent of ok) assert.ok(check({ ...intent, reply: 'x' }).ok, JSON.stringify(intent))
})

test('ids the home does not have are refused', () => {
  assert.match(problem({ action: 'delete', item: 'i9', reply: 'x' }), /no item "i9"/)
  assert.match(problem({ action: 'suggest', room: 'r7', reply: 'x' }), /no room "r7"/)
  const target = { action: 'add', what: 'rug', target: 'o5', relation: 'near', reply: 'x' }
  assert.match(problem(target), /no item or opening "o5"/)
  assert.ok(check({ ...target, target: 'o1' }).ok)
})

test('the JSON Schema offers the same choices as the check', () => {
  assert.deepEqual(INTENT_JSON_SCHEMA.properties.action.enum, [...ACTIONS])
  assert.deepEqual(INTENT_JSON_SCHEMA.properties.what.enum, WHATS)
  assert.ok(WHATS.includes('sofa') && WHATS.includes('coatStand'))
  assert.equal(WHATS[WHATS.length - 1], 'other')
})

test("furniture not in the library: what other, with the user's words", () => {
  const result = check({ action: 'add', what: 'other', otherWhat: ' a piano ', reply: 'x' })
  assert.ok(result.ok)
  assert.equal(result.intent.otherWhat, 'a piano')
  assert.match(problem({ action: 'add', what: 'piano', reply: 'x' }), /"what"/)
})
