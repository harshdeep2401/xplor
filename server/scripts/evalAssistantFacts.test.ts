import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { levelRooms, STYLES } from '@xplor/home'
import { ACTIONS, WHATS } from '../services/assistant/intent'
import { summarizeHome } from '../services/assistant/summary'
import { EVAL_HOMES } from './assistantEvalHomes'
import {
  colorFamily,
  compare,
  inDocumentTerms,
  selectionFor,
  summarize,
  type CaseResult,
  type EvalCase,
} from './evalAssistantFacts'

const cases = (
  JSON.parse(fs.readFileSync(path.join(__dirname, 'assistant-cases.json'), 'utf8')) as {
    cases: EvalCase[]
  }
).cases
const list = <T>(v: T | T[] | null | undefined): T[] =>
  v == null ? [] : Array.isArray(v) ? v : [v]

test('every case names things its home has', () => {
  assert.ok(cases.length >= 50)
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length)
  for (const c of cases) {
    const home = EVAL_HOMES[c.home]
    assert.ok(home, `${c.id}: home`)
    const level = home.levels[0]
    const items = new Set(level.items.map((i) => i.id))
    const openings = new Set(level.openings.map((o) => o.id))
    const rooms = new Set(levelRooms(level).map((r) => r.name))
    const e = c.expect
    for (const a of list(e.action)) assert.ok(ACTIONS.includes(a), `${c.id}: action ${a}`)
    for (const i of list(e.item)) assert.ok(items.has(i), `${c.id}: item ${i}`)
    for (const t of list(e.target))
      assert.ok(items.has(t) || openings.has(t), `${c.id}: target ${t}`)
    for (const r of list(e.room)) assert.ok(rooms.has(r), `${c.id}: room ${r}`)
    for (const w of list(e.what)) assert.ok(WHATS.includes(w), `${c.id}: what ${w}`)
    for (const s of list(e.style))
      assert.ok((STYLES as readonly string[]).includes(s), `${c.id}: style`)
    if (c.selected?.item) assert.ok(items.has(c.selected.item), `${c.id}: selected item`)
    if (c.selected?.room) assert.ok(rooms.has(c.selected.room), `${c.id}: selected room`)
  }
  // Every action is asked for.
  for (const a of ACTIONS)
    assert.ok(
      cases.some((c) => list(c.expect.action).includes(a)),
      a,
    )
})

test('the eval homes have five named rooms each', () => {
  for (const home of Object.values(EVAL_HOMES)) {
    const rooms = levelRooms(home.levels[0])
    assert.equal(rooms.length, 5)
    assert.ok(rooms.every((r) => r.name))
  }
})

test('the selection and the answer are put in document terms', () => {
  const home = EVAL_HOMES.flat
  const selection = selectionFor(home, { item: 'desk', room: 'Office' })
  assert.equal(selection.selectedItemId, 'desk')
  assert.equal(
    selection.selectedRoomId,
    levelRooms(home.levels[0]).find((r) => r.name === 'Office')?.id,
  )
  assert.deepEqual(selectionFor(home, undefined), {
    selectedItemId: undefined,
    selectedRoomId: undefined,
  })

  const summary = summarizeHome(home, selection)
  const alias = (map: Map<string, string>, id: string) => [...map].find(([, v]) => v === id)![0]
  const got = inDocumentTerms(
    {
      action: 'move',
      item: alias(summary.refs.items, 'desk'),
      target: alias(summary.refs.openings, 'office-window'),
      relation: 'near',
      room: alias(summary.refs.rooms, selection.selectedRoomId!),
      color: '#2255dd',
      reply: 'x',
    },
    summary,
    home,
  )
  assert.deepEqual(got, {
    action: 'move',
    item: 'desk',
    target: 'office-window',
    relation: 'near',
    room: 'Office',
    color: 'blue',
  })
  const item = alias(summary.refs.items, 'sofa')
  assert.equal(
    inDocumentTerms({ action: 'rotate', target: item, reply: 'x' }, summary, home).target,
    'sofa',
  )
})

test('furniture not in the library counts as the refusal it becomes', () => {
  const home = EVAL_HOMES.flat
  const summary = summarizeHome(home)
  const intent = { action: 'add', what: 'other', otherWhat: 'a piano', reply: 'x' } as const
  assert.deepEqual(inDocumentTerms(intent, summary, home), { action: 'none' })
})

test('only the expected fields are compared; lists, numbers and null', () => {
  const expect: EvalCase['expect'] = {
    action: ['move', 'rotate'],
    item: 'sofa',
    target: ['tv', 'tv-stand'],
    degrees: [90, -270],
    room: null,
    name: "Emma's room",
  }
  const right = {
    action: 'rotate',
    item: 'sofa',
    target: 'tv-stand',
    degrees: 90,
    relation: 'facing',
    name: ' emma’s  ROOM ',
  }
  assert.deepEqual(compare(expect, right), [])
  assert.deepEqual(
    compare(expect, { ...right, action: 'add', degrees: 45, room: 'Office', name: undefined }),
    ['action', 'degrees', 'room', 'name'],
  )
  assert.deepEqual(compare(expect, { ...right, degrees: '90' }), ['degrees'])
  // A refusal is right whatever else it says.
  assert.deepEqual(compare({ action: 'none', item: 'x' }, { action: 'none', item: 'y' }), [])
})

test('colours by family', () => {
  const families: [string, string][] = [
    ['#000000', 'black'],
    ['#ffffff', 'white'],
    ['#808080', 'grey'],
    ['#ff0000', 'red'],
    ['#8b0000', 'red'],
    ['#4a1010', 'red'],
    ['#ff8800', 'orange'],
    ['#8b4513', 'brown'],
    ['#ffff00', 'yellow'],
    ['#006400', 'green'],
    ['#0000ff', 'blue'],
    ['#87ceeb', 'blue'],
    ['#800080', 'purple'],
    ['#ff69b4', 'pink'],
  ]
  for (const [hex, family] of families) assert.equal(colorFamily(hex), family, hex)
})

test('the summary: accuracy, invalid answers, errors, latency and per action', () => {
  const evalCases = [
    { id: 'a', home: 'flat', request: '', expect: { action: 'add' } },
    { id: 'b', home: 'flat', request: '', expect: { action: 'add' } },
    { id: 'c', home: 'flat', request: '', expect: { action: ['move', 'rotate'] } },
    { id: 'd', home: 'flat', request: '', expect: { action: 'none' } },
  ] as EvalCase[]
  const result = (id: string, extra: Partial<CaseResult>): CaseResult => ({
    id,
    got: { action: 'add' },
    wrong: [],
    attempts: 1,
    ms: 100,
    problems: [],
    ...extra,
  })
  const summary = summarize(evalCases, [
    result('a', { ms: 100 }),
    result('b', { wrong: ['room'], ms: 300, attempts: 2, problems: ['x'] }),
    result('c', { got: null, wrong: ['answer'], ms: 200, attempts: 2, problems: ['x', 'y'] }),
    result('d', { got: null, wrong: ['error'], ms: 0, attempts: 0, error: 'down' }),
  ])
  assert.deepEqual(summary, {
    cases: 4,
    accuracy: 0.25,
    actionAccuracy: 0.5,
    invalidFirst: 0.5,
    invalidFinal: 0.25,
    errors: 1,
    p50Ms: 200,
    p95Ms: 300,
    byAction: {
      add: { cases: 2, correct: 1 },
      'move|rotate': { cases: 1, correct: 0 },
      none: { cases: 1, correct: 0 },
    },
  })
  const empty = summarize([], [])
  assert.equal(empty.accuracy, 0)
  assert.equal(empty.p50Ms, 0)
})
