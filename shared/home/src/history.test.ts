import { expect, test } from 'vitest'
import {
  MAX_STEPS,
  canRedo,
  canUndo,
  perform,
  redo,
  startHistory,
  undo,
  type Applied,
} from './history'

type Doc = number
type Cmd = number | 'fail'
const apply = (doc: Doc, cmd: Cmd): Applied<Doc> =>
  cmd === 'fail' ? { ok: false, reason: 'no' } : { ok: true, doc: doc + cmd }

test('a rejected command makes no step; undo and redo walk the steps', () => {
  let h = startHistory<Doc, Cmd>(0)
  const r = perform(h, 'fail', apply)
  expect(r.result).toEqual({ ok: false, reason: 'no' })
  expect(r.history).toBe(h)
  h = perform(h, 2, apply).history
  h = perform(h, 3, apply).history
  expect([h.doc, canUndo(h), canRedo(h)]).toEqual([5, true, false])
  h = undo(h)
  expect([h.doc, canRedo(h)]).toEqual([2, true])
  h = redo(h, apply)
  expect(h.doc).toBe(5)
  expect(undo(startHistory(1))).toEqual(startHistory(1))
  expect(redo(h, apply)).toBe(h)
})

test('a new step clears the redo list; a redo that no longer applies is dropped', () => {
  let h = startHistory<Doc, Cmd>(0)
  h = perform(h, 1, apply).history
  h = undo(h)
  expect(perform(h, 4, apply).history.future).toEqual([])
  const broken = { ...h, future: [{ command: 'fail' as Cmd, before: 0 }] }
  expect(redo(broken, apply).future).toEqual([])
})

test('only the last MAX_STEPS steps are kept', () => {
  let h = startHistory<Doc, Cmd>(0)
  for (let i = 0; i < MAX_STEPS + 5; i++) h = perform(h, 1, apply).history
  expect(h.past).toHaveLength(MAX_STEPS)
})
