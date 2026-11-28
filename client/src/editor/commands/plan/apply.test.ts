import { describe, expect, test } from 'vitest'
import type { DoorElement, EditorElement, WallElement, WindowElement } from '../../canvas/elements'
import { toCanvasV2 } from '../../canvas/canvasV2'
import { commandLog, perform, redo, startHistory, undo } from '../history'
import { applyPlanCommand, applyPlanCommands } from './apply'
import { parsePlanCommand, type PlanCommand, type PlanDoc } from './commands'

const wall = (id: string, sx: number, sy: number, ex: number, ey: number): WallElement => ({
  id,
  type: 'wall',
  startX: sx,
  startY: sy,
  endX: ex,
  endY: ey,
  thickness: 10,
})
const door = (id: string, x: number, y: number): DoorElement => ({
  id,
  type: 'door',
  x,
  y,
  width: 90,
  height: 4,
  rotation: 90,
})
const windowOn = (id: string, wallId: string | null, x: number, y: number): WindowElement => ({
  id,
  type: 'window',
  x,
  y,
  startX: x - 50,
  startY: y,
  width: 100,
  height: 10,
  rotation: 0,
  curvature: 0,
  attachedWallId: wallId,
})

const empty: PlanDoc = { elements: [], pixelsPerMetre: 100, wallHeight: 2.7 }

function applied(doc: PlanDoc, command: PlanCommand): PlanDoc {
  const result = applyPlanCommand(doc, command)
  if (!result.ok) throw new Error(result.reason)
  return result.doc
}

function rejected(doc: PlanDoc, command: PlanCommand): string {
  const result = applyPlanCommand(doc, command)
  if (result.ok) throw new Error('expected the command to be rejected')
  return result.reason
}

const withWalls = applied(empty, {
  type: 'addElements',
  elements: [wall('w1', 0, 0, 500, 0), wall('w2', 500, 0, 500, 400)],
})

describe('addElements', () => {
  test('adds, keeping what was there', () => {
    const doc = applied(withWalls, { type: 'addElements', elements: [door('d1', 500, 200)] })
    expect(doc.elements.map((el) => el.id)).toEqual(['w1', 'w2', 'd1'])
    expect(withWalls.elements).toHaveLength(2) // the old document is untouched
  })

  test('ids must be new and unique', () => {
    expect(
      rejected(withWalls, { type: 'addElements', elements: [wall('w1', 1, 1, 2, 2)] }),
    ).toMatch(/already an element with the id w1/)
    expect(
      rejected(empty, { type: 'addElements', elements: [door('d', 0, 0), door('d', 1, 1)] }),
    ).toMatch(/already/)
  })

  test('elements must be valid and windows attach to real walls', () => {
    const thin = { ...wall('w9', 0, 0, 1, 1), thickness: 0 }
    expect(rejected(empty, { type: 'addElements', elements: [thin] })).toMatch(/w9 is not valid/)
    const nan = { ...door('d9', 0, 0), x: Number.NaN }
    expect(rejected(empty, { type: 'addElements', elements: [nan] })).toMatch(/not valid/)
    expect(
      rejected(withWalls, { type: 'addElements', elements: [windowOn('x', 'nope', 0, 0)] }),
    ).toMatch(/wall that doesn't exist/)
    // A wall added in the same command counts.
    const both = applied(empty, {
      type: 'addElements',
      elements: [wall('w5', 0, 0, 100, 0), windowOn('x5', 'w5', 50, 0)],
    })
    expect(both.elements).toHaveLength(2)
    expect(rejected(empty, { type: 'addElements', elements: [] })).toMatch(/Nothing/)
  })
})

describe('removeElements', () => {
  test('removes, and takes the windows attached to a removed wall', () => {
    const doc = applied(withWalls, {
      type: 'addElements',
      elements: [
        windowOn('win1', 'w1', 250, 0),
        windowOn('win2', null, 500, 100),
        door('d1', 0, 0),
      ],
    })
    const after = applied(doc, { type: 'removeElements', ids: ['w1'] })
    expect(after.elements.map((el) => el.id)).toEqual(['w2', 'win2', 'd1'])
  })

  test('every id must exist', () => {
    expect(rejected(withWalls, { type: 'removeElements', ids: ['w1', 'ghost'] })).toMatch(/ghost/)
    expect(rejected(withWalls, { type: 'removeElements', ids: [] })).toMatch(/Nothing/)
  })
})

describe('moveElements', () => {
  test('moves only the given elements', () => {
    const doc = applied(withWalls, { type: 'moveElements', ids: ['w2'], dx: 10, dy: -5 })
    expect(doc.elements[0]).toEqual(withWalls.elements[0])
    expect(doc.elements[1]).toMatchObject({ startX: 510, startY: -5, endX: 510, endY: 395 })
  })

  test('a zero, unknown or broken move is refused', () => {
    expect(rejected(withWalls, { type: 'moveElements', ids: ['w1'], dx: 0, dy: 0 })).toMatch(/zero/)
    expect(rejected(withWalls, { type: 'moveElements', ids: ['x'], dx: 1, dy: 0 })).toMatch(
      /No element/,
    )
    expect(
      rejected(withWalls, { type: 'moveElements', ids: ['w1'], dx: Number.NaN, dy: 0 }),
    ).toMatch(/not a number/)
    expect(rejected(withWalls, { type: 'moveElements', ids: [], dx: 1, dy: 0 })).toMatch(/Nothing/)
  })
})

describe('patchElement', () => {
  test("changes some fields; the element's type decides which", () => {
    const doc = applied(withWalls, { type: 'patchElement', id: 'w1', patch: { thickness: 25 } })
    expect(doc.elements[0]).toEqual({ ...withWalls.elements[0], thickness: 25 })
  })

  test('id, type, unknown fields and bad values are refused', () => {
    const patch = (p: Record<string, unknown>) =>
      rejected(withWalls, { type: 'patchElement', id: 'w1', patch: p })
    expect(patch({ id: 'other' })).toMatch(/doesn't fit a wall/)
    expect(patch({ type: 'door' })).toMatch(/doesn't fit a wall/)
    expect(patch({ text: 'hello' })).toMatch(/doesn't fit a wall/)
    expect(patch({ thickness: -1 })).toMatch(/thickness/)
    expect(patch({ thickness: 10 })).toMatch(/Nothing changes/)
    expect(rejected(withWalls, { type: 'patchElement', id: 'ghost', patch: { x: 1 } })).toMatch(
      /ghost/,
    )
  })

  test("a window can only attach to a wall that's there", () => {
    const doc = applied(withWalls, {
      type: 'addElements',
      elements: [windowOn('win', null, 250, 0)],
    })
    expect(
      applied(doc, { type: 'patchElement', id: 'win', patch: { attachedWallId: 'w1' } })
        .elements[2],
    ).toMatchObject({
      attachedWallId: 'w1',
    })
    expect(
      rejected(doc, { type: 'patchElement', id: 'win', patch: { attachedWallId: 'zz' } }),
    ).toMatch(/doesn't exist/)
  })
})

describe('scale and wall height', () => {
  test('are part of the drawing', () => {
    const doc = applied(empty, { type: 'setScale', pixelsPerMetre: 40 })
    expect(doc.pixelsPerMetre).toBe(40)
    expect(applied(doc, { type: 'setWallHeight', metres: 2.5 }).wallHeight).toBe(2.5)
  })

  test('must be above zero, and change something', () => {
    expect(rejected(empty, { type: 'setScale', pixelsPerMetre: 0 })).toMatch(/above zero/)
    expect(rejected(empty, { type: 'setWallHeight', metres: Number.NaN })).toMatch(/above zero/)
    expect(rejected(empty, { type: 'setScale', pixelsPerMetre: 100 })).toMatch(/Nothing changes/)
    expect(rejected(empty, { type: 'setWallHeight', metres: 2.7 })).toMatch(/Nothing changes/)
  })
})

describe('batch', () => {
  test('applies every step, or none', () => {
    const ok = applied(empty, {
      type: 'batch',
      commands: [
        { type: 'addElements', elements: [wall('a', 0, 0, 10, 0)] },
        { type: 'moveElements', ids: ['a'], dx: 5, dy: 0 },
      ],
    })
    expect(ok.elements[0]).toMatchObject({ startX: 5, endX: 15 })
    const reason = rejected(empty, {
      type: 'batch',
      commands: [
        { type: 'addElements', elements: [wall('a', 0, 0, 10, 0)] },
        { type: 'removeElements', ids: ['b'] },
      ],
    })
    expect(reason).toMatch(/^Step 2 of 2: No element with the id b/)
    expect(rejected(empty, { type: 'batch', commands: [] })).toMatch(/Nothing/)
  })
})

describe('history', () => {
  test('one command is one undo step; redo replays it; a rejected command adds none', () => {
    let h = startHistory<PlanDoc, PlanCommand>(empty)
    h = perform(
      h,
      { type: 'addElements', elements: [wall('w1', 0, 0, 100, 0)] },
      applyPlanCommand,
    ).history
    h = perform(h, { type: 'setScale', pixelsPerMetre: 50 }, applyPlanCommand).history
    const refused = perform(h, { type: 'removeElements', ids: ['nope'] }, applyPlanCommand)
    expect(refused.result.ok).toBe(false)
    expect(refused.history).toBe(h)

    h = undo(h)
    expect(h.doc.pixelsPerMetre).toBe(100)
    expect(h.doc.elements).toHaveLength(1)
    h = undo(undo(h)) // undoing past the start does nothing
    expect(h.doc).toBe(empty)
    h = redo(redo(h, applyPlanCommand), applyPlanCommand)
    expect(h.doc.pixelsPerMetre).toBe(50)
    expect(redo(h, applyPlanCommand)).toBe(h)
    expect(commandLog(h).map((c) => c.type)).toEqual(['addElements', 'setScale'])
  })

  test('a new command after an undo drops the redo', () => {
    let h = startHistory<PlanDoc, PlanCommand>(empty)
    h = perform(h, { type: 'setScale', pixelsPerMetre: 50 }, applyPlanCommand).history
    h = undo(h)
    h = perform(h, { type: 'setWallHeight', metres: 3 }, applyPlanCommand).history
    expect(h.future).toHaveLength(0)
  })
})

describe('commands from outside', () => {
  test('are checked before they are applied', () => {
    expect(parsePlanCommand({ type: 'setScale', pixelsPerMetre: 40 })).toEqual({
      ok: true,
      command: { type: 'setScale', pixelsPerMetre: 40 },
    })
    expect(parsePlanCommand({ type: 'explode' })).toMatchObject({ ok: false })
    const bad = parsePlanCommand({ type: 'addElements', elements: [{ id: 'x', type: 'wall' }] })
    expect(bad).toMatchObject({ ok: false, reason: expect.stringMatching(/elements\.0/) })
    expect(
      parsePlanCommand({ type: 'batch', commands: [{ type: 'setWallHeight', metres: 3 }] }).ok,
    ).toBe(true)
  })
})

// The plan's "done when": a test drives a whole drawing by dispatching
// commands only. A 5 x 4 m living room beside a 3.6 x 4 m bedroom, joined by a
// door, with a window, drawn at 100 px/m.
test('a whole two-room plan built from commands only', () => {
  const walls: EditorElement[] = [
    wall('n1', 0, 0, 500, 0),
    wall('n2', 500, 0, 860, 0),
    wall('e', 860, 0, 860, 400),
    wall('s', 860, 400, 0, 400),
    wall('w', 0, 400, 0, 0),
    wall('mid', 500, 0, 500, 400),
  ]
  const commands: PlanCommand[] = [
    { type: 'setScale', pixelsPerMetre: 50 },
    { type: 'addElements', elements: walls },
    { type: 'addElements', elements: [door('d1', 500, 200)] },
    { type: 'addElements', elements: [windowOn('win1', 'n1', 250, 0)] },
    { type: 'patchElement', id: 'win1', patch: { width: 150 } },
    { type: 'setScale', pixelsPerMetre: 100 },
    { type: 'setWallHeight', metres: 2.8 },
  ]
  // Every command is valid JSON from outside, too.
  const fromJson = commands.map((c) => parsePlanCommand(JSON.parse(JSON.stringify(c))))
  expect(fromJson.every((r) => r.ok)).toBe(true)

  const result = applyPlanCommands(empty, commands)
  if (!result.ok) throw new Error(result.reason)
  const canvas = toCanvasV2(result.doc.elements, result.doc.pixelsPerMetre, result.doc.wallHeight)

  expect(canvas.scale.pixelsPerMetre).toBe(100)
  expect(canvas.wallHeight).toBe(2.8)
  expect(canvas.walls.map((w) => w.id)).toEqual(['n1', 'n2', 'e', 's', 'w', 'mid'])
  expect(canvas.openings).toEqual([
    expect.objectContaining({ id: 'd1', type: 'door', wallId: 'mid' }),
    expect.objectContaining({ id: 'win1', type: 'window', wallId: 'n1', width: 150 }),
  ])
})
