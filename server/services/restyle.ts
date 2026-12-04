// Restyle (P5.5): swap a room's or the whole home's furniture for pieces of one
// style that do the same job. Pure and deterministic: the plan is ONE batch
// command the editor applies as one undo step (the user's answers 13 to 16).
//
//   - A piece's job is its recommender role (rules.ts): the first role of its
//     room's kit it fills, else the first role anywhere.
//   - Its new version is the style's piece for that role closest in size
//     (width + depth), for that room type when the style has one, else any.
//   - The new piece takes the old one's spot and turn. A piece that stands
//     with its back to a wall (wall / above / beside roles) keeps its back
//     where it was, so a deeper bed doesn't push into the wall; others keep
//     their centre. Whatever stood on top of it (a lamp on a nightstand) moves
//     up or down with its new top.
//   - Each swap must pass the home's own rules (applyHomeCommand: no new
//     conflict), stay where it was put (not shifted by the area rule) and stay
//     in its room. If no piece of the style fits, the old piece stays and is
//     reported ("no room"); if the style has no piece for the role, the same
//     ("no match"). Nothing is moved to another spot.
//   - Restyling the whole home also sets its style (floors and paint follow);
//     restyling one room doesn't.
//
// A piece is from the catalog by its catalogId, or (older projects, whose
// pieces may lack one) by its model file. Furniture not from the catalog
// (imported models, shapes) is left alone.
import {
  applyHomeCommand,
  itemSolid,
  levelRooms,
  pointInPolygon,
  type HomeCommand,
  type HomeV1,
  type Item,
  type Level,
  type RoomFact,
  type Style,
} from '@xplor/home'
import type { RoomType } from './converter/types'
import { KITS, ROLES, fillsRole, type Role } from './recommender/rules'
import type { CatalogItem } from './recommender/types'

export type KeptReason = 'noMatch' | 'noRoom'

export interface RestyleSwap {
  itemId: string
  // The piece's name before and after.
  from: string
  to: string
  role: string
}

export interface RestyleKept {
  itemId: string
  name: string
  // The role's words ("bed"), or null when the piece fills no role.
  role: string | null
  reason: KeptReason
}

export interface RestylePlan {
  // The whole restyle as one command, or null when nothing would change.
  command: HomeCommand | null
  swapped: RestyleSwap[]
  kept: RestyleKept[]
  // Catalog pieces already in the style (left as they are).
  alreadyInStyle: number
}

export interface RestyleInput {
  home: HomeV1
  catalog: CatalogItem[]
  style: Style
  // One room (an id from levelRooms of `levelId`), or the whole home.
  roomId?: string
  // The level `roomId` is on (default: the first).
  levelId?: string
}

// Back to the wall: the back edge stays put when the piece is swapped.
const BACK_TO_WALL = new Set<Role['mode']['kind']>(['wall', 'above', 'beside'])
// A piece whose bottom is this close to another's top stands on it.
const RESTING_M = 0.02
const ROLE_LIST = Object.values(ROLES)

// Rows seeded before P5.1 carry no style; they are the Kenney kit ('simple').
const inStyle = (item: CatalogItem, style: Style): boolean =>
  item.styles.includes(style) || (style === 'simple' && item.styles.length === 0)

const kitRoles = (type: RoomType | undefined): Role[] =>
  type ? KITS[type].map((e) => ROLES[e.role]) : []

export function roleOf(item: CatalogItem, type: RoomType | undefined): Role | null {
  return [...kitRoles(type), ...ROLE_LIST].find((role) => fillsRole(item, role)) ?? null
}

// Order of work: anchors first (a room's kit lists them first), so the lamp
// moves with its new nightstand.
function roleOrder(role: Role | null, type: RoomType | undefined): number {
  if (!role) return Number.MAX_SAFE_INTEGER
  const inKit = kitRoles(type).indexOf(role)
  return inKit >= 0 ? inKit : 1000 + ROLE_LIST.indexOf(role)
}

export const realSize = (item: Item) => ({
  x: Math.abs(item.baseSize.x * item.scale.x),
  y: Math.abs(item.baseSize.y * item.scale.y),
  z: Math.abs(item.baseSize.z * item.scale.z),
})

// The style's pieces for `role`, closest in size to `old` first.
function candidates(
  catalog: CatalogItem[],
  role: Role,
  type: RoomType | undefined,
  style: Style,
  old: Item,
): CatalogItem[] {
  const ofStyle = catalog.filter((c) => c.dimensions && inStyle(c, style) && fillsRole(c, role))
  const forRoom = type ? ofStyle.filter((c) => c.roomTypes.includes(type)) : []
  const size = realSize(old)
  return (forRoom.length ? forRoom : ofStyle)
    .map((c, i) => ({
      c,
      i,
      off: Math.abs(c.dimensions!.x - size.x) + Math.abs(c.dimensions!.z - size.z),
    }))
    .sort((a, b) => a.off - b.off || a.i - b.i)
    .map((v) => v.c)
}

// The new piece in the old one's place, and the commands that put it there.
function swapFor(level: Level, old: Item, next: CatalogItem, role: Role) {
  const d = next.dimensions!
  const shift = BACK_TO_WALL.has(role.mode.kind) ? (d.z - realSize(old).z) / 2 : 0
  // The piece's front (model +z) on the plan, for its turn about the vertical.
  const turn = old.rotation.y
  const item: Item = {
    id: old.id,
    name: next.name,
    kind: 'model',
    source: next.fileUrl,
    catalogId: next.id,
    baseSize: { x: d.x, y: d.y, z: d.z },
    position: {
      x: old.position.x + Math.sin(turn) * shift,
      y: old.position.y + Math.cos(turn) * shift,
      elevation: old.position.elevation,
    },
    rotation: old.rotation,
    scale: { x: 1, y: 1, z: 1 },
  }
  const lift = itemSolid(item).top - itemSolid(old).top
  const resting = Math.abs(lift) < 1e-9 ? [] : restingOn(level, old)
  const commands: HomeCommand[] = [
    { type: 'removeObjects', levelId: level.id, ids: [old.id] },
    { type: 'addItems', levelId: level.id, items: [item] },
    ...resting.map((o): HomeCommand => ({
      type: 'transformItem',
      levelId: level.id,
      id: o.id,
      position: { ...o.position, elevation: o.position.elevation + lift },
    })),
  ]
  return { item, commands }
}

// What stands on top of `item` (a lamp on a nightstand, a TV on its stand).
export function restingOn(level: Level, item: Item): Item[] {
  const below = itemSolid(item)
  return level.items.filter(
    (o) =>
      o.id !== item.id &&
      Math.abs(itemSolid(o).bottom - below.top) <= RESTING_M &&
      pointInPolygon(o.position, below.footprint),
  )
}

const sameSpot = (a: Item['position'], b: Item['position']) =>
  Math.abs(a.x - b.x) < 1e-9 &&
  Math.abs(a.y - b.y) < 1e-9 &&
  Math.abs(a.elevation - b.elevation) < 1e-9

export function planRestyle({ home, catalog, style, roomId, levelId }: RestyleInput): RestylePlan {
  const byId = new Map(catalog.map((c) => [c.id, c]))
  const byFile = new Map(catalog.map((c) => [c.fileUrl, c]))
  const entryOf = (item: Item) =>
    (item.catalogId ? byId.get(item.catalogId) : undefined) ?? byFile.get(item.source)
  const swapped: RestyleSwap[] = []
  const kept: RestyleKept[] = []
  const steps: HomeCommand[] = []
  let alreadyInStyle = 0
  let current = home

  const levels = roomId
    ? home.levels.filter((l) => l.id === (levelId ?? home.levels[0].id))
    : home.levels
  for (const start of levels) {
    const rooms = levelRooms(start)
    const roomOf = (item: Item): RoomFact | undefined =>
      rooms.find((r) => r.itemIds.includes(item.id))
    const work = start.items
      .map((item, i) => {
        const room = roomOf(item)
        const entry = entryOf(item)
        const type = room?.type as RoomType | undefined
        return { item, i, room, entry, type, role: entry ? roleOf(entry, type) : null }
      })
      .filter((w) => w.entry && w.item.kind === 'model' && (!roomId || w.room?.id === roomId))
      .sort((a, b) => roleOrder(a.role, a.type) - roleOrder(b.role, b.type) || a.i - b.i)

    for (const { item, entry, role, room, type } of work) {
      if (inStyle(entry!, style)) {
        alreadyInStyle++
        continue
      }
      const name = item.name ?? entry!.name
      const options = role ? candidates(catalog, role, type, style, item) : []
      if (!role || options.length === 0) {
        kept.push({ itemId: item.id, name, role: role?.label ?? null, reason: 'noMatch' })
        continue
      }
      let done = false
      for (const next of options) {
        const level = current.levels.find((l) => l.id === start.id)!
        const old = level.items.find((i) => i.id === item.id)!
        const { item: wanted, commands } = swapFor(level, old, next, role)
        const result = applyHomeCommand(current, { type: 'batch', commands })
        if (!result.ok) continue
        const placed = result.doc.levels
          .find((l) => l.id === start.id)!
          .items.find((i) => i.id === item.id)!
        if (!sameSpot(placed.position, wanted.position)) continue
        if (room && !pointInPolygon(placed.position, room.polygon)) continue
        current = result.doc
        steps.push(...commands)
        swapped.push({ itemId: item.id, from: name, to: next.name, role: role.label })
        done = true
        break
      }
      if (!done) kept.push({ itemId: item.id, name, role: role.label, reason: 'noRoom' })
    }
  }

  if (!roomId && home.style !== style) steps.push({ type: 'setStyle', style })
  return {
    command: steps.length ? { type: 'batch', commands: steps } : null,
    swapped,
    kept,
    alreadyInStyle,
  }
}
