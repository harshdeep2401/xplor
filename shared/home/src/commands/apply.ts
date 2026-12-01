// applyHomeCommand: the only way a home changes. Pure and total: it returns the
// new home, or the reason the command can't apply (then nothing changes and no
// undo step is made). Rules that every source of change must obey live here;
// reading the mouse (snapping, angle lock) lives in the tools.
//
// The rules:
//   - ids are unique across the whole home;
//   - an opening is on an existing wall of its level and fits on it; a removed
//     wall takes its openings with it;
//   - items are kept inside the level's editing area (clamped, like the 3D grid);
//   - no command may create a NEW conflict (an item in a wall, two items
//     overlapping, an item outside every room, an opening that doesn't fit).
//     Conflicts that already exist don't block anything.
import {
  conflictKey,
  describeConflict,
  editingArea,
  levelConflicts,
  levelRooms,
  type Conflict,
} from '../describe'
import { boundsOf } from '../geometry'
import type { Applied } from '../history'
import { itemSolid } from '../solids'
import type { HomeV1, Item, Level } from '../types'
import {
  itemSchema,
  labelSchema,
  lightSchema,
  openingSchema,
  wallSchema,
  type HomeCommand,
} from './commands'
import type { z } from 'zod'

const reject = (reason: string): Applied<HomeV1> => ({ ok: false, reason })
const NOTHING = 'Nothing changes.'

function allIds(home: HomeV1): Set<string> {
  const ids = new Set<string>()
  for (const l of home.levels) {
    ids.add(l.id)
    for (const list of [l.walls, l.openings, l.labels, l.items, l.lights]) {
      for (const o of list) ids.add(o.id)
    }
  }
  return ids
}

// Validate new objects and claim their ids. Returns a reason when one is wrong.
function checkNew<T extends { id: string }>(
  home: HomeV1,
  objects: T[],
  schema: z.ZodType<T>,
  what: string,
): string | null {
  if (objects.length === 0) return `No ${what} to add.`
  const taken = allIds(home)
  for (const o of objects) {
    const valid = schema.safeParse(o)
    if (!valid.success) {
      const issue = valid.error.issues[0]
      const field = issue?.path.length ? `${issue.path.join('.')}: ` : ''
      return `That ${what} is not valid: ${field}${issue?.message}`
    }
    if (taken.has(o.id)) return `The id ${o.id} is already taken.`
    taken.add(o.id)
  }
  return null
}

// Apply `patch` to the object with `id` in one of the level's lists; null
// values remove the field. Rejects an unknown id or a patch that changes nothing.
function patchIn<T extends { id: string }>(
  list: T[],
  id: string,
  patch: Record<string, unknown>,
  schema: z.ZodType<T>,
  what: string,
): { ok: true; list: T[] } | { ok: false; reason: string } {
  const target = list.find((o) => o.id === id)
  if (!target) return { ok: false, reason: `No ${what} with the id ${id}.` }
  const next: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id') return { ok: false, reason: `A ${what}'s id can't change.` }
    if (value === null) delete next[key]
    else if (value !== undefined) next[key] = value
  }
  const valid = schema.safeParse(next)
  if (!valid.success) {
    const issue = valid.error.issues[0]
    const field = issue?.path.length ? `${issue.path.join('.')}: ` : ''
    return { ok: false, reason: `That change doesn't fit a ${what}: ${field}${issue?.message}` }
  }
  if (JSON.stringify(valid.data) === JSON.stringify(target)) return { ok: false, reason: NOTHING }
  return { ok: true, list: list.map((o) => (o.id === id ? valid.data : o)) }
}

// Move an item the least distance that puts it inside the editing area: within
// the plan area, on or above the floor, under the ceiling (an item too tall
// stands on the floor). The same as the 3D editor's keepInRoom today.
export function keepInArea(item: Item, level: Level): Item {
  const area = editingArea(level)
  const solid = itemSolid(item)
  const b = boundsOf(solid.footprint)
  if (!b) return item
  const shift = (min: number, max: number, lo: number, hi: number) =>
    min < lo ? lo - min : max > hi ? Math.max(hi - max, lo - min) : 0
  const dx = shift(b.minX, b.maxX, area.centre.x - area.width / 2, area.centre.x + area.width / 2)
  const dy = shift(b.minY, b.maxY, area.centre.y - area.length / 2, area.centre.y + area.length / 2)
  const dz = shift(solid.bottom, solid.top, 0, area.height)
  if (dx === 0 && dy === 0 && dz === 0) return item
  const p = item.position
  return { ...item, position: { x: p.x + dx, y: p.y + dy, elevation: p.elevation + dz } }
}

type LevelChange = { ok: true; level: Level } | { ok: false; reason: string }

function changeLevel(home: HomeV1, levelId: string, change: (l: Level) => LevelChange) {
  const level = home.levels.find((l) => l.id === levelId)
  if (!level) return reject(`No level with the id ${levelId}.`)
  const result = change(level)
  if (!result.ok) return reject(result.reason)
  return {
    ok: true as const,
    doc: { ...home, levels: home.levels.map((l) => (l.id === levelId ? result.level : l)) },
  }
}

const scalePoint = (p: { x: number; y: number }, k: number) => ({ x: p.x * k, y: p.y * k })

function rescale(home: HomeV1, k: number): HomeV1 {
  const levels = home.levels.map((l): Level => ({
    ...l,
    ...(l.area ? { area: { width: l.area.width * k, length: l.area.length * k } } : {}),
    walls: l.walls.map((w) => ({
      ...w,
      start: scalePoint(w.start, k),
      end: scalePoint(w.end, k),
      thickness: w.thickness * k,
      ...(w.curvature ? { curvature: w.curvature * k } : {}),
    })),
    openings: l.openings.map((o) => ({ ...o, width: o.width * k })),
    labels: l.labels.map((t) => ({
      ...t,
      position: scalePoint(t.position, k),
      ...(t.fontSize ? { fontSize: t.fontSize * k } : {}),
    })),
    items: l.items.map((i) => ({
      ...i,
      position: { ...i.position, x: i.position.x * k, y: i.position.y * k },
    })),
    lights: l.lights.map((g) => ({
      ...g,
      position: { ...g.position, x: g.position.x * k, y: g.position.y * k },
      ...(g.target ? { target: { ...g.target, x: g.target.x * k, y: g.target.y * k } } : {}),
    })),
  }))
  const trace = home.trace
    ? { pixelsPerMetre: home.trace.pixelsPerMetre / k, offset: scalePoint(home.trace.offset, k) }
    : undefined
  return { ...home, levels, ...(trace ? { trace } : {}) }
}

// The command's effect, before the conflict rule.
function applyRaw(home: HomeV1, command: HomeCommand): Applied<HomeV1> {
  switch (command.type) {
    case 'addWalls': {
      const problem = checkNew(home, command.walls, wallSchema, 'wall')
      if (problem) return reject(problem)
      return changeLevel(home, command.levelId, (l) => ({
        ok: true,
        level: { ...l, walls: [...l.walls, ...command.walls] },
      }))
    }
    case 'updateWall':
      return changeLevel(home, command.levelId, (l) => {
        const r = patchIn(l.walls, command.id, command.patch, wallSchema, 'wall')
        return r.ok ? { ok: true, level: { ...l, walls: r.list } } : r
      })
    case 'addOpenings': {
      const problem = checkNew(home, command.openings, openingSchema, 'opening')
      if (problem) return reject(problem)
      return changeLevel(home, command.levelId, (l) => {
        const orphan = command.openings.find((o) => !l.walls.some((w) => w.id === o.wallId))
        if (orphan) return { ok: false, reason: `No wall ${orphan.wallId} for ${orphan.id}.` }
        return { ok: true, level: { ...l, openings: [...l.openings, ...command.openings] } }
      })
    }
    case 'updateOpening':
      return changeLevel(home, command.levelId, (l) => {
        const r = patchIn(l.openings, command.id, command.patch, openingSchema, 'opening')
        if (!r.ok) return r
        const moved = r.list.find((o) => o.id === command.id)!
        if (!l.walls.some((w) => w.id === moved.wallId)) {
          return { ok: false, reason: `No wall ${moved.wallId} on this level.` }
        }
        return { ok: true, level: { ...l, openings: r.list } }
      })
    case 'addLabels': {
      const problem = checkNew(home, command.labels, labelSchema, 'label')
      if (problem) return reject(problem)
      return changeLevel(home, command.levelId, (l) => ({
        ok: true,
        level: { ...l, labels: [...l.labels, ...command.labels] },
      }))
    }
    case 'updateLabel':
      return changeLevel(home, command.levelId, (l) => {
        const r = patchIn(l.labels, command.id, command.patch, labelSchema, 'label')
        return r.ok ? { ok: true, level: { ...l, labels: r.list } } : r
      })
    case 'addItems': {
      const problem = checkNew(home, command.items, itemSchema, 'item')
      if (problem) return reject(problem)
      return changeLevel(home, command.levelId, (l) => ({
        ok: true,
        level: { ...l, items: [...l.items, ...command.items.map((i) => keepInArea(i, l))] },
      }))
    }
    case 'transformItem':
      return changeLevel(home, command.levelId, (l) => {
        const { position, rotation, scale } = command
        if (!position && !rotation && !scale) return { ok: false, reason: NOTHING }
        const patch = { position, rotation, scale }
        const r = patchIn(l.items, command.id, patch, itemSchema, 'item')
        if (!r.ok) return r
        const before = l.items.find((i) => i.id === command.id)!
        const items = r.list.map((i) => (i.id === command.id ? keepInArea(i, l) : i))
        const after = items.find((i) => i.id === command.id)!
        if (JSON.stringify(after) === JSON.stringify(before)) return { ok: false, reason: NOTHING }
        return { ok: true, level: { ...l, items } }
      })
    case 'updateItem':
      return changeLevel(home, command.levelId, (l) => {
        const r = patchIn(l.items, command.id, command.patch, itemSchema, 'item')
        return r.ok ? { ok: true, level: { ...l, items: r.list } } : r
      })
    case 'addLights': {
      const problem = checkNew(home, command.lights, lightSchema, 'light')
      if (problem) return reject(problem)
      return changeLevel(home, command.levelId, (l) => ({
        ok: true,
        level: { ...l, lights: [...l.lights, ...command.lights] },
      }))
    }
    case 'updateLight':
      return changeLevel(home, command.levelId, (l) => {
        const r = patchIn(l.lights, command.id, command.patch, lightSchema, 'light')
        return r.ok ? { ok: true, level: { ...l, lights: r.list } } : r
      })
    case 'moveObjects':
      return changeLevel(home, command.levelId, (l) => moveObjects(l, command))
    case 'removeObjects':
      return changeLevel(home, command.levelId, (l) => removeObjects(l, command.ids))
    case 'setWallHeight':
      return changeLevel(home, command.levelId, (l) => {
        if (!(command.metres > 0)) return { ok: false, reason: 'A wall height is above zero.' }
        if (command.metres === l.wallHeight) return { ok: false, reason: NOTHING }
        return { ok: true, level: { ...l, wallHeight: command.metres } }
      })
    case 'setArea':
      return changeLevel(home, command.levelId, (l) => {
        if (!(command.width > 0) || !(command.length > 0)) {
          return { ok: false, reason: 'An area is above zero both ways.' }
        }
        if (l.area?.width === command.width && l.area.length === command.length) {
          return { ok: false, reason: NOTHING }
        }
        const level = { ...l, area: { width: command.width, length: command.length } }
        return {
          ok: true,
          level: { ...level, items: level.items.map((i) => keepInArea(i, level)) },
        }
      })
    case 'rescalePlan':
      if (!(command.factor > 0) || !Number.isFinite(command.factor)) {
        return reject('The scale factor is a number above zero.')
      }
      if (command.factor === 1) return reject(NOTHING)
      return { ok: true, doc: rescale(home, command.factor) }
    case 'setTrace': {
      if (JSON.stringify(command.trace ?? undefined) === JSON.stringify(home.trace)) {
        return reject(NOTHING)
      }
      const { trace: _old, ...rest } = home
      return { ok: true, doc: command.trace ? { ...rest, trace: command.trace } : rest }
    }
    case 'setAmbient': {
      const ambient = { color: command.color, intensity: command.intensity }
      if (JSON.stringify(home.environment?.ambient) === JSON.stringify(ambient)) {
        return reject(NOTHING)
      }
      return { ok: true, doc: { ...home, environment: { ...home.environment, ambient } } }
    }
    case 'setStyle': {
      if ((command.style ?? undefined) === home.style) return reject(NOTHING)
      const { style: _old, ...rest } = home
      return { ok: true, doc: command.style ? { ...rest, style: command.style } : rest }
    }
    case 'batch': {
      if (command.commands.length === 0) return reject('Nothing to do.')
      let current = home
      for (const [i, inner] of command.commands.entries()) {
        const result = applyRaw(current, inner)
        if (!result.ok) {
          return reject(`Step ${i + 1} of ${command.commands.length}: ${result.reason}`)
        }
        current = result.doc
      }
      return { ok: true, doc: current }
    }
  }
}

function moveObjects(
  l: Level,
  { ids, dx, dy }: { ids: string[]; dx: number; dy: number },
): LevelChange {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return { ok: false, reason: 'The move is not a number.' }
  }
  if (dx === 0 && dy === 0) return { ok: false, reason: 'The move is zero.' }
  const move = new Set(ids)
  const known = new Set([...l.walls, ...l.labels, ...l.items, ...l.lights].map((o) => o.id))
  for (const id of ids) {
    if (l.openings.some((o) => o.id === id)) {
      return { ok: false, reason: `Opening ${id} moves with its wall.` }
    }
    if (!known.has(id)) return { ok: false, reason: `No object with the id ${id}.` }
  }
  const by = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + dx, y: p.y + dy })
  const level: Level = {
    ...l,
    walls: l.walls.map((w) => (move.has(w.id) ? { ...w, start: by(w.start), end: by(w.end) } : w)),
    labels: l.labels.map((t) => (move.has(t.id) ? { ...t, position: by(t.position) } : t)),
    lights: l.lights.map((g) =>
      move.has(g.id)
        ? { ...g, position: by(g.position), ...(g.target ? { target: by(g.target) } : {}) }
        : g,
    ),
    items: l.items.map((i) => (move.has(i.id) ? { ...i, position: by(i.position) } : i)),
  }
  return {
    ok: true,
    level: { ...level, items: level.items.map((i) => (move.has(i.id) ? keepInArea(i, level) : i)) },
  }
}

function removeObjects(l: Level, ids: string[]): LevelChange {
  const all = [...l.walls, ...l.openings, ...l.labels, ...l.items, ...l.lights]
  const unknown = ids.find((id) => !all.some((o) => o.id === id))
  if (unknown) return { ok: false, reason: `No object with the id ${unknown}.` }
  const gone = new Set(ids)
  for (const o of l.openings) if (gone.has(o.wallId)) gone.add(o.id)
  const keep = <T extends { id: string }>(list: T[]) => list.filter((o) => !gone.has(o.id))
  return {
    ok: true,
    level: {
      ...l,
      walls: keep(l.walls),
      openings: keep(l.openings),
      labels: keep(l.labels),
      items: keep(l.items),
      lights: keep(l.lights),
    },
  }
}

// Conflicts that block. "Outside every room" is not one by itself (closing a
// room must not be blocked by furniture standing elsewhere); a wall change that
// leaves an item homeless is checked separately below.
function blockingConflicts(level: Level, rooms: ReturnType<typeof levelRooms>): Conflict[] {
  return levelConflicts(level, rooms).filter((c) => c.kind !== 'itemOutsideRooms')
}

const inSomeRoom = (rooms: ReturnType<typeof levelRooms>) =>
  new Set(rooms.flatMap((r) => r.itemIds))

// The first problem `after` has that `before` didn't, on any changed level:
// a new blocking conflict, or (when the walls changed) an item that stood in a
// room and no longer stands in any.
export function newConflict(before: HomeV1, after: HomeV1): string | null {
  for (const level of after.levels) {
    const old = before.levels.find((l) => l.id === level.id)
    if (old === level) continue // untouched (documents are immutable)
    const rooms = levelRooms(level)
    const oldRooms = old ? levelRooms(old) : []
    const had = new Set((old ? blockingConflicts(old, oldRooms) : []).map(conflictKey))
    const fresh = blockingConflicts(level, rooms).find((c) => !had.has(conflictKey(c)))
    if (fresh) return describeConflict(fresh, level)
    const wallsChanged =
      old !== undefined &&
      old.walls !== level.walls &&
      JSON.stringify(old.walls) !== JSON.stringify(level.walls)
    if (old && wallsChanged) {
      const wasHoused = inSomeRoom(oldRooms)
      const housed = inSomeRoom(rooms)
      const homeless = level.items.find((i) => wasHoused.has(i.id) && !housed.has(i.id))
      if (homeless) {
        return describeConflict({ kind: 'itemOutsideRooms', itemId: homeless.id }, level)
      }
    }
  }
  return null
}

export function applyHomeCommand(home: HomeV1, command: HomeCommand): Applied<HomeV1> {
  const result = applyRaw(home, command)
  if (!result.ok) return result
  const conflict = newConflict(home, result.doc)
  return conflict ? reject(conflict) : result
}

export function applyHomeCommands(home: HomeV1, commands: HomeCommand[]): Applied<HomeV1> {
  return applyHomeCommand(home, { type: 'batch', commands })
}
