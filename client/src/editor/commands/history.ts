// Undo/redo over commands, for any editor (docs/plans/f9-command-layer-design.md).
// Pure: every function returns a new History and never mutates one.
//
// Each step remembers the command and the document as it was before it:
//   undo  = go back to `before`
//   redo  = apply the command again (commands are deterministic, so this gives
//           the same document it gave the first time)
// Documents are immutable plain data, so `before` shares almost everything with
// the current document and costs little memory.

// What applying a command gives: the new document, or why it can't be applied.
export type Applied<D> = { ok: true; doc: D } | { ok: false; reason: string }

export interface Step<D, C> {
  command: C
  before: D
}

export interface History<D, C> {
  doc: D
  past: Step<D, C>[]
  // Undone steps, most recently undone last.
  future: Step<D, C>[]
}

// The oldest steps are forgotten beyond this.
export const MAX_STEPS = 200

export function startHistory<D, C>(doc: D): History<D, C> {
  return { doc, past: [], future: [] }
}

// Apply `command` as one new step. A rejected command leaves the history as it
// was (no step) and says why.
export function perform<D, C>(
  history: History<D, C>,
  command: C,
  apply: (doc: D, command: C) => Applied<D>,
): { history: History<D, C>; result: Applied<D> } {
  const result = apply(history.doc, command)
  if (!result.ok) return { history, result }
  const past = [...history.past, { command, before: history.doc }].slice(-MAX_STEPS)
  return { history: { doc: result.doc, past, future: [] }, result }
}

export function undo<D, C>(history: History<D, C>): History<D, C> {
  const last = history.past[history.past.length - 1]
  if (!last) return history
  return {
    doc: last.before,
    past: history.past.slice(0, -1),
    future: [...history.future, last],
  }
}

export function redo<D, C>(
  history: History<D, C>,
  apply: (doc: D, command: C) => Applied<D>,
): History<D, C> {
  const next = history.future[history.future.length - 1]
  if (!next) return history
  const result = apply(history.doc, next.command)
  // Can't happen for deterministic commands; if it ever does, drop the redo.
  if (!result.ok) return { ...history, future: [] }
  return {
    doc: result.doc,
    past: [...history.past, next],
    future: history.future.slice(0, -1),
  }
}

export const canUndo = (history: History<unknown, unknown>) => history.past.length > 0
export const canRedo = (history: History<unknown, unknown>) => history.future.length > 0

// The commands that made the current document, oldest first: an edit log.
export function commandLog<D, C>(history: History<D, C>): C[] {
  return history.past.map((step) => step.command)
}
