// applyPlanCommand: the only way a 2D drawing changes. Pure and total: it
// returns the new drawing, or the reason the command can't apply (and then
// nothing changes and no undo step is made). Rules every source of change must
// follow live here; reading the mouse (snapping, angle lock) lives in the tools.
import type { EditorElement } from '../../canvas/elements'
import { translateElements } from '../../canvas/editing'
import type { Applied } from '../history'
import { elementSchema, patchSchemas, type PlanCommand, type PlanDoc } from './commands'

const reject = (reason: string): Applied<PlanDoc> => ({ ok: false, reason })

function missing(doc: PlanDoc, ids: string[]): string[] {
  const known = new Set(doc.elements.map((el) => el.id))
  return ids.filter((id) => !known.has(id))
}

function addElements(doc: PlanDoc, elements: EditorElement[]): Applied<PlanDoc> {
  if (elements.length === 0) return reject('Nothing to add.')
  const taken = new Set(doc.elements.map((el) => el.id))
  const wallIds = new Set(doc.elements.filter((el) => el.type === 'wall').map((el) => el.id))
  for (const el of elements) if (el.type === 'wall') wallIds.add(el.id)

  for (const el of elements) {
    const valid = elementSchema.safeParse(el)
    if (!valid.success) {
      return reject(`Element ${el.id} is not valid: ${valid.error.issues[0]?.message}`)
    }
    if (taken.has(el.id)) return reject(`There is already an element with the id ${el.id}.`)
    taken.add(el.id)
    if (el.type === 'window' && el.attachedWallId && !wallIds.has(el.attachedWallId)) {
      return reject(`Window ${el.id} is attached to a wall that doesn't exist.`)
    }
  }
  return { ok: true, doc: { ...doc, elements: [...doc.elements, ...elements] } }
}

function removeElements(doc: PlanDoc, ids: string[]): Applied<PlanDoc> {
  const unknown = missing(doc, ids)
  if (ids.length === 0) return reject('Nothing to remove.')
  if (unknown.length) return reject(`No element with the id ${unknown[0]}.`)
  const removed = new Set(ids)
  // A window attached to a removed wall has nothing to sit in: it goes too.
  for (const el of doc.elements) {
    if (el.type === 'window' && el.attachedWallId && removed.has(el.attachedWallId)) {
      removed.add(el.id)
    }
  }
  return { ok: true, doc: { ...doc, elements: doc.elements.filter((el) => !removed.has(el.id)) } }
}

function moveElements(doc: PlanDoc, ids: string[], dx: number, dy: number): Applied<PlanDoc> {
  const unknown = missing(doc, ids)
  if (ids.length === 0) return reject('Nothing to move.')
  if (unknown.length) return reject(`No element with the id ${unknown[0]}.`)
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return reject('The move is not a number.')
  if (dx === 0 && dy === 0) return reject('The move is zero.')
  return {
    ok: true,
    doc: { ...doc, elements: translateElements(doc.elements, new Set(ids), dx, dy) },
  }
}

function patchElement(doc: PlanDoc, id: string, patch: Record<string, unknown>): Applied<PlanDoc> {
  const target = doc.elements.find((el) => el.id === id)
  if (!target) return reject(`No element with the id ${id}.`)
  const parsed = patchSchemas[target.type].strict().safeParse(patch)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path.length ? `${issue.path.join('.')}: ` : ''
    return reject(`That change doesn't fit a ${target.type}: ${field}${issue?.message}`)
  }
  const changes = Object.entries(parsed.data).filter(
    ([key, value]) => (target as unknown as Record<string, unknown>)[key] !== value,
  )
  if (changes.length === 0) return reject('Nothing changes.')
  if (target.type === 'window' && 'attachedWallId' in parsed.data) {
    const wallId = parsed.data.attachedWallId
    if (wallId && !doc.elements.some((el) => el.type === 'wall' && el.id === wallId)) {
      return reject(`Window ${id} can't attach to a wall that doesn't exist.`)
    }
  }
  const next = { ...target, ...Object.fromEntries(changes) } as EditorElement
  return {
    ok: true,
    doc: { ...doc, elements: doc.elements.map((el) => (el.id === id ? next : el)) },
  }
}

function positive(value: number, what: string): string | null {
  return Number.isFinite(value) && value > 0 ? null : `${what} must be a number above zero.`
}

export function applyPlanCommand(doc: PlanDoc, command: PlanCommand): Applied<PlanDoc> {
  switch (command.type) {
    case 'addElements':
      return addElements(doc, command.elements)
    case 'removeElements':
      return removeElements(doc, command.ids)
    case 'moveElements':
      return moveElements(doc, command.ids, command.dx, command.dy)
    case 'patchElement':
      return patchElement(doc, command.id, command.patch)
    case 'setScale': {
      const problem = positive(command.pixelsPerMetre, 'The scale')
      if (problem) return reject(problem)
      if (command.pixelsPerMetre === doc.pixelsPerMetre) return reject('Nothing changes.')
      return { ok: true, doc: { ...doc, pixelsPerMetre: command.pixelsPerMetre } }
    }
    case 'setWallHeight': {
      const problem = positive(command.metres, 'The wall height')
      if (problem) return reject(problem)
      if (command.metres === doc.wallHeight) return reject('Nothing changes.')
      return { ok: true, doc: { ...doc, wallHeight: command.metres } }
    }
    case 'batch': {
      if (command.commands.length === 0) return reject('Nothing to do.')
      let current = doc
      for (const [i, inner] of command.commands.entries()) {
        const result = applyPlanCommand(current, inner)
        if (!result.ok)
          return reject(`Step ${i + 1} of ${command.commands.length}: ${result.reason}`)
        current = result.doc
      }
      return { ok: true, doc: current }
    }
  }
}

// Apply commands one after another, stopping at the first that can't apply.
export function applyPlanCommands(doc: PlanDoc, commands: PlanCommand[]): Applied<PlanDoc> {
  return applyPlanCommand(doc, { type: 'batch', commands })
}
