// The AI editor's intent turned into a home change (P8.1). Deterministic and
// model-free: the model only names what to do (intent.ts); here its short ids
// become document ids, new and moved furniture is placed by the recommender's
// geometry (the model never gives coordinates), and every change is one
// command that `applyHomeCommand` has accepted, so it applies as one undo step.
//
// The user's answers (continue-p8.md, 5 to 8): all eight actions; furniture
// not in the library is refused by name; when the asked-for spot is taken the
// piece goes to the best free spot in the same room and the reply says so;
// when the server refuses, it writes the sentence, so a model can never claim a
// change that didn't happen. The model's own reply is shown for a change made
// as asked, for a suggestion and for `none`.
import { randomUUID } from 'node:crypto'
import {
  applyHomeCommand,
  homeToSceneV1,
  levelRooms,
  pointAlongWall,
  pointInPolygon,
  STYLE_NAMES,
  type HomeCommand,
  type HomeV1,
  type Item,
  type Level,
  type Opening,
  type Point,
  type RoomFact,
} from '@xplor/home'
import { planRestyle, realSize, restingOn, roleOf } from '../restyle'
import { type Box, angleFacing, dot, frontOf } from '../recommender/geometry'
import { boxOfPlacement } from '../recommender/placement'
import { ROOM_WORDS, roomForPlacing, styleRank, type PlaceRequest } from '../recommender/ruleBased'
import { KITS, ROLES, fillsRole, type Role } from '../recommender/rules'
import { BREAK, placeScored } from '../recommender/scoredPlacement'
import type { CatalogItem, Placement } from '../recommender/types'
import { OTHER, type Intent } from './intent'
import { itemName, roomsBeside, type HomeSummary } from './summary'

// Why nothing changes. `model` = the model's own `none`.
export type RefusalReason =
  | 'model'
  | 'notInLibrary'
  | 'noRooms'
  | 'noSpace'
  | 'needsAnchor'
  | 'blocked'
  | 'nothingToChange'
  | 'notFound'

export type Resolution =
  // A change for the editor to preview, then apply as one undo step. `select`:
  // the piece to select afterwards (a new or moved one).
  | { kind: 'change'; command: HomeCommand; reply: string; select?: string }
  // Open the suggestions for this room (a levelRooms id).
  | { kind: 'suggest'; roomId: string; reply: string }
  | { kind: 'refuse'; reason: RefusalReason; reply: string }

export interface ResolveInput {
  home: HomeV1
  // The summary the model was shown (its short ids).
  summary: HomeSummary
  intent: Intent
  catalog: CatalogItem[]
  // New labels' ids (tests pass a fixed one).
  newId?: (prefix: string) => string
}

// A spot counts as near a target within this gap between their outlines.
const NEAR_M = 0.6
// Facing = the front looks within 30° of the target.
const FACING_COS = Math.cos(Math.PI / 6)
// How many sizes of a piece to try before saying there's no space.
const VARIANTS = 4
const TURN = 2 * Math.PI
// A turned piece that hits something may shift this far, in rings this apart.
const NUDGE_M = 0.1
const NUDGE_RINGS = 10
const NUDGE_STEPS = 16

const refuse = (reason: RefusalReason, reply: string): Resolution => ({
  kind: 'refuse',
  reason,
  reply,
})

export function resolveIntent(input: ResolveInput): Resolution {
  const { intent } = input
  const level = input.home.levels.find((l) => l.id === input.summary.levelId)
  if (!level) return refuse('notFound', "I can't find that floor of your home any more.")
  const ctx = context(input, level)
  switch (intent.action) {
    case 'none':
      return refuse('model', intent.reply)
    case 'add':
      return add(ctx)
    case 'move':
      return move(ctx)
    case 'rotate':
      return rotate(ctx)
    case 'delete':
      return remove(ctx)
    case 'recolor':
      return recolor(ctx)
    case 'restyle':
      return restyle(ctx)
    case 'renameRoom':
      return rename(ctx)
    case 'suggest': {
      const room = ctx.room(intent.room)
      return room
        ? { kind: 'suggest', roomId: room.id, reply: intent.reply }
        : refuse('notFound', NOT_FOUND)
    }
  }
}

const NOT_FOUND = "I can't find that in your home any more. Try asking again."

// --- What the intent names ---------------------------------------------------

type Target = { kind: 'item'; item: Item } | { kind: 'opening'; opening: Opening }

interface Context {
  input: ResolveInput
  intent: Intent
  home: HomeV1
  level: Level
  rooms: RoomFact[]
  item: (short?: string) => Item | undefined
  room: (short?: string) => RoomFact | undefined
  target: (short?: string) => Target | undefined
  catalogEntry: (item: Item) => CatalogItem | undefined
}

function context(input: ResolveInput, level: Level): Context {
  const { refs } = input.summary
  const rooms = levelRooms(level)
  const byId = new Map(input.catalog.map((c) => [c.id, c]))
  const byFile = new Map(input.catalog.map((c) => [c.fileUrl, c]))
  const item = (short?: string) => {
    const id = short && refs.items.get(short)
    return id ? level.items.find((i) => i.id === id) : undefined
  }
  return {
    input,
    intent: input.intent,
    home: input.home,
    level,
    rooms,
    item,
    room: (short) => {
      const id = short && refs.rooms.get(short)
      return id ? rooms.find((r) => r.id === id) : undefined
    },
    target: (short) => {
      const found = item(short)
      if (found) return { kind: 'item', item: found }
      const id = short && refs.openings.get(short)
      const opening = id ? level.openings.find((o) => o.id === id) : undefined
      return opening ? { kind: 'opening', opening } : undefined
    },
    catalogEntry: (i) => (i.catalogId ? byId.get(i.catalogId) : undefined) ?? byFile.get(i.source),
  }
}

const roomOfItem = (ctx: Context, item: Item) => ctx.rooms.find((r) => r.itemIds.includes(item.id))

function roomOfTarget(ctx: Context, target: Target): RoomFact | undefined {
  if (target.kind === 'item') return roomOfItem(ctx, target.item)
  return roomsBeside(target.opening, ctx.level, ctx.rooms)[0]
}

// A piece's job: its catalog entry's role, else the role its name says
// ("Double bed" -> bed; the longest match, the room's kit first).
function roleOfItem(ctx: Context, item: Item): Role | null {
  const type = roomOfItem(ctx, item)?.type
  const entry = ctx.catalogEntry(item)
  if (entry) {
    const role = roleOf(entry, type)
    if (role) return role
  }
  const name = ` ${itemName(item).toLowerCase()} `
  const kit = type ? KITS[type].map((e) => e.role) : []
  const matches = Object.values(ROLES)
    .flatMap((role) =>
      [role.label, ...role.tags]
        .filter((word) => name.includes(` ${word.toLowerCase()} `))
        .map((word) => ({ role, length: word.length })),
    )
    .sort(
      (a, b) =>
        b.length - a.length || Number(kit.includes(b.role.id)) - Number(kit.includes(a.role.id)),
    )
  return matches[0]?.role ?? null
}

// --- Words --------------------------------------------------------------------

const quoted = (item: Item) => `"${itemName(item)}"`
const article = (word: string) => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`)
const roomPhrase = (room: RoomFact) =>
  room.name ? `"${room.name}"` : `the ${ROOM_WORDS[room.type] ?? 'room'}`

function targetPhrase(target: Target): string {
  return target.kind === 'item' ? quoted(target.item) : `the ${target.opening.type}`
}

// --- Geometry (scene-v1: plan x, plan y = scene z, up = scene y) ---------------

function itemBox(item: Item, level: Level): Box {
  const size = realSize(item)
  return {
    centre: { x: item.position.x, z: item.position.y },
    angle: item.rotation.y,
    hw: size.x / 2,
    hd: size.z / 2,
    y0: level.elevation + item.position.elevation,
    y1: level.elevation + item.position.elevation + size.y,
  }
}

function openingBox(opening: Opening, level: Level): Box | null {
  const wall = level.walls.find((w) => w.id === opening.wallId)
  if (!wall) return null
  const at = pointAlongWall(wall, opening.offset)
  const angle = Math.atan2(-(wall.end.y - wall.start.y), wall.end.x - wall.start.x)
  const sill = opening.sillHeight ?? 0
  return {
    centre: { x: at.x, z: at.y },
    angle,
    hw: opening.width / 2,
    hd: wall.thickness / 2,
    y0: level.elevation + sill,
    y1: level.elevation + sill + opening.height,
  }
}

const targetBox = (ctx: Context, target: Target): Box | null =>
  target.kind === 'item' ? itemBox(target.item, ctx.level) : openingBox(target.opening, ctx.level)

const radius = (b: Box) => Math.hypot(b.hw, b.hd)

// The extra cost of a spot for "near" / "facing" a target: BREAK when it isn't
// (so a strict placer won't take it), plus a little per metre so the closest
// such spot wins.
function preference(relation: 'near' | 'facing', target: Box): (b: Box) => number {
  return (b) => {
    const d = { x: target.centre.x - b.centre.x, z: target.centre.z - b.centre.z }
    const dist = Math.hypot(d.x, d.z)
    if (relation === 'near') {
      return (dist > radius(b) + radius(target) + NEAR_M ? BREAK : 0) + 0.1 * dist
    }
    const looks = dist > 1e-9 ? dot(frontOf(b.angle), d) / dist : 1
    return (looks < FACING_COS ? BREAK : 0) + 0.25 * (1 - looks) + 0.05 * dist
  }
}

// The plan position and turn of a placed piece.
function fromPlacement(p: Placement, level: Level) {
  return {
    position: { x: p.position.x, y: p.position.z, elevation: p.position.y - level.elevation },
    angle: p.rotationY,
  }
}

const normalAngle = (a: number) => {
  const r = (((a + Math.PI) % TURN) + TURN) % TURN
  return Math.round((r - Math.PI) * 1e6) / 1e6
}

// --- Placing one piece in one room ---------------------------------------------

interface Ask {
  room: RoomFact
  role: Role
  // Sizes to try, best first (metres: x width, y height, z depth).
  sizes: { x: number; y: number; z: number }[]
  target?: Target
  relation?: 'near' | 'facing'
  // Pieces left out of the scene (the one being moved and what stands on it).
  without: string[]
}

type Spot =
  | { ok: true; placement: Placement; size: number; asked: boolean }
  | { ok: false; reason: 'needsAnchor' | 'noSpace' }

// Where the room's spots go: a clean spot as asked; else a clean spot
// anywhere in the room (the user's answer 7); else the least bad spot, as
// asked if it can be. `accept` checks the home's own rules for a spot.
function findSpot(ctx: Context, ask: Ask, accept: (p: Placement, size: number) => boolean): Spot {
  const home = withoutItems(ctx.home, ctx.level.id, ask.without)
  const room = roomForPlacing(homeToSceneV1(home), ask.room.id)
  if (!room) return { ok: false, reason: 'noSpace' }
  const level = home.levels.find((l) => l.id === ctx.level.id)!

  // What stands in the room, by role: anchors for nightstands, lamps, chairs.
  const placed = new Map<string, Box[]>()
  for (const item of level.items) {
    if (!ask.room.itemIds.includes(item.id)) continue
    const role = roleOfItem(ctx, item)
    if (role) placed.set(role.id, [...(placed.get(role.id) ?? []), itemBox(item, level)])
  }

  const goal = ask.target ? targetBox(ctx, ask.target) : null
  // A target the piece belongs on or by (the lamp on THIS nightstand) is its anchor.
  const onTarget =
    ask.target?.kind === 'item' &&
    ask.role.anchor &&
    roleOfItem(ctx, ask.target.item)?.id === ask.role.anchor
  const anchors =
    onTarget && goal ? [goal] : ask.role.anchor ? (placed.get(ask.role.anchor) ?? []) : []
  // Only what stands on something needs it there (a TV, a lamp); a coffee
  // table with no sofa goes in the middle, a chair with no table by a wall.
  let role = ask.role
  if (!anchors.length) {
    if (role.mode.kind === 'on') return { ok: false, reason: 'needsAnchor' }
    if (role.mode.kind === 'front') role = { ...role, mode: { kind: 'centre' } }
    if (role.mode.kind === 'around') role = { ...role, mode: { kind: 'wall' } }
  }
  const prefer = goal && !onTarget && ask.relation ? preference(ask.relation, goal) : undefined

  const passes: { strict: boolean; prefer?: (b: Box) => number }[] = prefer
    ? [{ strict: true, prefer }, { strict: true }, { strict: false, prefer }]
    : [{ strict: true }, { strict: false }]
  for (const pass of passes) {
    for (const [index, size] of ask.sizes.slice(0, VARIANTS).entries()) {
      const request: PlaceRequest = {
        role,
        size,
        space: room.space,
        anchors,
        faceTargets: [],
        placed,
        later: [],
        strict: pass.strict,
        ...(pass.prefer ? { prefer: pass.prefer } : {}),
      }
      const placement = placeScored(request)
      if (!placement || !accept(placement, index)) continue
      const box = boxOfPlacement(placement, size)
      return { ok: true, placement, size: index, asked: !prefer || prefer(box) < BREAK }
    }
  }
  return { ok: false, reason: 'noSpace' }
}

function withoutItems(home: HomeV1, levelId: string, ids: string[]): HomeV1 {
  if (!ids.length) return home
  return {
    ...home,
    levels: home.levels.map((l) =>
      l.id === levelId ? { ...l, items: l.items.filter((i) => !ids.includes(i.id)) } : l,
    ),
  }
}

const accepted = (ctx: Context, command: HomeCommand) => applyHomeCommand(ctx.home, command).ok

// The room for a new piece: the one named, else the target's, else the
// biggest room whose kind usually has it, else the biggest room.
function roomForNew(ctx: Context, role: Role): RoomFact | undefined {
  const named = ctx.room(ctx.intent.room)
  if (named) return named
  const target = ctx.target(ctx.intent.target)
  const ofTarget = target && roomOfTarget(ctx, target)
  if (ofTarget) return ofTarget
  const byArea = [...ctx.rooms].sort((a, b) => b.area - a.area)
  return byArea.find((r) => KITS[r.type].some((e) => e.role === role.id)) ?? byArea[0]
}

// The library's pieces for a role in a room, best first (the recommender's
// order: the home's style, then the kit's preference).
function variantsFor(ctx: Context, role: Role, room: RoomFact): CatalogItem[] {
  const entry = KITS[room.type].find((e) => e.role === role.id)
  const fitting = (type?: RoomFact['type']) =>
    ctx.input.catalog
      .map((item, i) => ({ item, i }))
      .filter(({ item }) => item.dimensions && fillsRole(item, role, type))
  const list = fitting(room.type).length ? fitting(room.type) : fitting()
  return list
    .map((v) => ({
      ...v,
      rank: styleRank(v.item, ctx.home.style),
      pref: entry?.prefer?.(v.item, room.area) ?? 0,
    }))
    .sort((a, b) => a.rank - b.rank || b.pref - a.pref || a.i - b.i)
    .map((v) => v.item)
}

// "There's no space facing the TV, so it goes elsewhere in the living room."
function elsewhere(ask: Ask, what: string): string {
  const where = ask.target ? `${ask.relation ?? 'near'} ${targetPhrase(ask.target)}` : 'there'
  return `There's no free space ${where}, so ${what} goes elsewhere in ${roomPhrase(ask.room)}.`
}

function spotRefusal(reason: 'needsAnchor' | 'noSpace', role: Role, room: RoomFact): Resolution {
  if (reason === 'needsAnchor' && role.anchor) {
    const anchor = ROLES[role.anchor]?.label ?? role.anchor
    return refuse(
      'needsAnchor',
      `${capitalise(article(role.label))} stands on ${article(anchor)}, and ${roomPhrase(room)} ` +
        'has none yet: add one first.',
    )
  }
  return refuse(
    'noSpace',
    `There's no free space for ${article(role.label)} in ${roomPhrase(room)}.`,
  )
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// --- The actions ------------------------------------------------------------------

function add(ctx: Context): Resolution {
  const { intent } = ctx
  if (intent.what === OTHER || !intent.what) {
    return refuse(
      'notInLibrary',
      `I can't add ${intent.otherWhat ?? 'that'} yet: it isn't in the furniture library.`,
    )
  }
  const role = ROLES[intent.what]
  if (!role)
    return refuse('notInLibrary', "I can't add that yet: it isn't in the furniture library.")
  if (!ctx.rooms.length) {
    return refuse('noRooms', 'Your plan has no rooms yet: close the walls first, then ask again.')
  }
  const room = roomForNew(ctx, role)
  if (!room) return refuse('notFound', NOT_FOUND)
  const variants = variantsFor(ctx, role, room)
  if (!variants.length) {
    return refuse('notInLibrary', `The furniture library has no ${role.label} yet.`)
  }
  const target = ctx.target(intent.target)
  const ask: Ask = {
    room,
    role,
    sizes: variants.map((v) => v.dimensions!),
    target,
    relation: intent.relation,
    without: [],
  }
  const id = (ctx.input.newId ?? defaultId)('item')
  const make = (p: Placement, index: number): HomeCommand => {
    const chosen = variants[index]
    const { position, angle } = fromPlacement(p, ctx.level)
    const item: Item = {
      id,
      name: chosen.name,
      kind: 'model',
      source: chosen.fileUrl,
      catalogId: chosen.id,
      baseSize: { ...chosen.dimensions! },
      position,
      rotation: { x: 0, y: angle, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    }
    return { type: 'addItems', levelId: ctx.level.id, items: [item] }
  }
  const spot = findSpot(ctx, ask, (p, i) => accepted(ctx, make(p, i)))
  if (!spot.ok) return spotRefusal(spot.reason, role, room)
  return {
    kind: 'change',
    command: make(spot.placement, spot.size),
    reply: spot.asked ? intent.reply : elsewhere(ask, `the ${role.label}`),
    select: id,
  }
}

// A piece and what stands on it, turned by `turn` about the piece's centre and
// moved so the piece lands at `to`: one transform each.
function carry(ctx: Context, item: Item, to: Item['position'], angle: number): HomeCommand[] {
  const turn = angle - item.rotation.y
  const lift = to.elevation - item.position.elevation
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  const commands: HomeCommand[] = [
    {
      type: 'transformItem',
      levelId: ctx.level.id,
      id: item.id,
      position: to,
      rotation: { ...item.rotation, y: normalAngle(angle) },
    },
  ]
  for (const top of restingOn(ctx.level, item)) {
    // Scene x, z = plan x, y; a turn of θ about the vertical maps (x, z) to
    // (x cos θ + z sin θ, -x sin θ + z cos θ).
    const dx = top.position.x - item.position.x
    const dz = top.position.y - item.position.y
    commands.push({
      type: 'transformItem',
      levelId: ctx.level.id,
      id: top.id,
      position: {
        x: round(to.x + dx * c + dz * s),
        y: round(to.y - dx * s + dz * c),
        elevation: round(top.position.elevation + lift),
      },
      rotation: { ...top.rotation, y: normalAngle(top.rotation.y + turn) },
    })
  }
  return commands
}

const round = (n: number) => Math.round(n * 1e6) / 1e6
const asOne = (commands: HomeCommand[]): HomeCommand =>
  commands.length === 1 ? commands[0] : { type: 'batch', commands }

function move(ctx: Context): Resolution {
  const { intent } = ctx
  const item = ctx.item(intent.item)
  if (!item) return refuse('notFound', NOT_FOUND)
  const target = ctx.target(intent.target)
  if (target?.kind === 'item' && target.item.id === item.id) {
    return refuse('nothingToChange', `${capitalise(quoted(item))} can't go next to itself.`)
  }
  const room =
    ctx.room(intent.room) ?? (target && roomOfTarget(ctx, target)) ?? roomOfItem(ctx, item)
  if (!room)
    return refuse('noRooms', 'Your plan has no rooms yet: close the walls first, then ask again.')
  // A piece with no known job is placed like most furniture: back to a wall.
  const role: Role = roleOfItem(ctx, item) ?? {
    id: 'piece',
    label: itemName(item).toLowerCase(),
    tags: [],
    mode: { kind: 'wall' },
  }
  const resting = restingOn(ctx.level, item).map((i) => i.id)
  const ask: Ask = {
    room,
    role,
    sizes: [realSize(item)],
    target,
    relation: intent.relation ?? (target ? 'near' : undefined),
    without: [item.id, ...resting],
  }
  const make = (p: Placement) => {
    const { position, angle } = fromPlacement(p, ctx.level)
    return asOne(carry(ctx, item, position, angle))
  }
  const spot = findSpot(ctx, ask, (p) => accepted(ctx, make(p)))
  // "Make the sofa face the TV" with no free spot facing it elsewhere: turn it
  // where it stands.
  if ((!spot.ok || !spot.asked) && target && ask.relation === 'facing') {
    if (roomOfItem(ctx, item) === room) {
      const turned = rotate({ ...ctx, intent: { ...intent, action: 'rotate' } })
      if (turned.kind === 'change') return turned
    }
  }
  if (!spot.ok) {
    return spot.reason === 'needsAnchor'
      ? spotRefusal('needsAnchor', role, room)
      : refuse('noSpace', `There's no free space for ${quoted(item)} in ${roomPhrase(room)}.`)
  }
  return {
    kind: 'change',
    command: make(spot.placement),
    reply: spot.asked ? intent.reply : elsewhere(ask, quoted(item)),
    select: item.id,
  }
}

function rotate(ctx: Context): Resolution {
  const { intent } = ctx
  const item = ctx.item(intent.item)
  if (!item) return refuse('notFound', NOT_FOUND)
  const target = ctx.target(intent.target)
  let angle: number
  if (target) {
    const goal = targetBox(ctx, target)
    if (!goal) return refuse('notFound', NOT_FOUND)
    const d = { x: goal.centre.x - item.position.x, z: goal.centre.z - item.position.y }
    if (Math.hypot(d.x, d.z) < 1e-6) {
      return refuse('nothingToChange', `${capitalise(quoted(item))} can't face itself.`)
    }
    angle = angleFacing(d)
  } else {
    // Clockwise seen from above (the 2D plan draws y down): a negative turn
    // about the vertical, as rotation.y turns the front from +y toward +x.
    angle = item.rotation.y - ((intent.degrees ?? 0) * Math.PI) / 180
  }
  if (Math.abs(normalAngle(angle) - normalAngle(item.rotation.y)) < 1e-6) {
    return refuse('nothingToChange', `${capitalise(quoted(item))} already faces that way.`)
  }
  const command = asOne(carry(ctx, item, item.position, angle))
  const applied = applyHomeCommand(ctx.home, command)
  if (applied.ok) return { kind: 'change', command, reply: intent.reply, select: item.id }
  // Turned, it hits something (a desk against a wall): the nearest spot in its
  // room where it fits turned, within a metre.
  const room = roomOfItem(ctx, item)
  for (let ring = 1; ring <= NUDGE_RINGS; ring++) {
    for (let k = 0; k < NUDGE_STEPS; k++) {
      const a = (2 * Math.PI * k) / NUDGE_STEPS
      const to = {
        ...item.position,
        x: round(item.position.x + ring * NUDGE_M * Math.cos(a)),
        y: round(item.position.y + ring * NUDGE_M * Math.sin(a)),
      }
      if (room && !pointInPolygon(to, room.polygon)) continue
      const nudged = asOne(carry(ctx, item, to, angle))
      if (!accepted(ctx, nudged)) continue
      return {
        kind: 'change',
        command: nudged,
        reply: `${intent.reply} It moves a little to fit.`,
        select: item.id,
      }
    }
  }
  return refuse('blocked', `I can't turn ${quoted(item)} that way: ${applied.reason}`)
}

function remove(ctx: Context): Resolution {
  const { intent } = ctx
  const item = ctx.item(intent.item)
  if (!item) return refuse('notFound', NOT_FOUND)
  // What stood on it goes too, rather than float.
  const resting = restingOn(ctx.level, item)
  const command: HomeCommand = {
    type: 'removeObjects',
    levelId: ctx.level.id,
    ids: [item.id, ...resting.map((i) => i.id)],
  }
  const applied = applyHomeCommand(ctx.home, command)
  if (!applied.ok) return refuse('blocked', `I can't remove ${quoted(item)}: ${applied.reason}`)
  const also = resting.length
    ? ` ${resting.map(quoted).join(' and ')} on it ${resting.length > 1 ? 'go' : 'goes'} too.`
    : ''
  return { kind: 'change', command, reply: `${intent.reply}${also}` }
}

function recolor(ctx: Context): Resolution {
  const { intent } = ctx
  const item = ctx.item(intent.item)
  if (!item || !intent.color) return refuse('notFound', NOT_FOUND)
  const color = intent.color.toLowerCase()
  if (item.color?.toLowerCase() === color) {
    return refuse('nothingToChange', `${capitalise(quoted(item))} is already that colour.`)
  }
  const command: HomeCommand = {
    type: 'updateItem',
    levelId: ctx.level.id,
    id: item.id,
    patch: { color },
  }
  const applied = applyHomeCommand(ctx.home, command)
  if (!applied.ok) return refuse('blocked', `I can't recolour ${quoted(item)}: ${applied.reason}`)
  return { kind: 'change', command, reply: intent.reply, select: item.id }
}

function restyle(ctx: Context): Resolution {
  const { intent } = ctx
  if (!intent.style) return refuse('notFound', NOT_FOUND)
  const room = intent.room ? ctx.room(intent.room) : undefined
  if (intent.room && !room) return refuse('notFound', NOT_FOUND)
  const style = STYLE_NAMES[intent.style]
  const plan = planRestyle({
    home: ctx.home,
    catalog: ctx.input.catalog,
    style: intent.style,
    roomId: room?.id,
    levelId: ctx.level.id,
  })
  if (!plan.command) {
    const where = room ? roomPhrase(room) : 'your home'
    return refuse(
      'nothingToChange',
      plan.kept.length
        ? `The furniture library has no ${style} pieces that fit there yet.`
        : plan.alreadyInStyle
          ? `${capitalise(where)} is already ${style}.`
          : `None of the furniture in ${where} is from the library, so there is nothing to swap.`,
    )
  }
  const kept = plan.kept.length
  const note = kept
    ? ` ${kept} ${kept > 1 ? 'pieces stay' : 'piece stays'} as ${kept > 1 ? 'they are' : 'it is'}: no ${style} version fits.`
    : ''
  return { kind: 'change', command: plan.command, reply: `${intent.reply}${note}` }
}

function rename(ctx: Context): Resolution {
  const { intent } = ctx
  const room = ctx.room(intent.room)
  const name = intent.name?.trim()
  if (!room || !name) return refuse('notFound', NOT_FOUND)
  if (room.name === name) {
    return refuse('nothingToChange', `That room is already called "${name}".`)
  }
  // A room's name is the first label inside it (describeRoom).
  const label = ctx.level.labels.find(
    (l) => l.text.trim() && pointInPolygon(l.position, room.polygon),
  )
  const command: HomeCommand = label
    ? { type: 'updateLabel', levelId: ctx.level.id, id: label.id, patch: { text: name } }
    : {
        type: 'addLabels',
        levelId: ctx.level.id,
        labels: [
          {
            id: (ctx.input.newId ?? defaultId)('label'),
            position: pointInside(room.polygon),
            text: name,
          },
        ],
      }
  const applied = applyHomeCommand(ctx.home, command)
  if (!applied.ok) return refuse('blocked', `I can't rename that room: ${applied.reason}`)
  return { kind: 'change', command, reply: intent.reply }
}

const defaultId = (prefix: string) => `${prefix}-${randomUUID()}`

// A point well inside a room: its corners' average when that's inside (most
// rooms), else the inside point of a 20 × 20 grid farthest from its edges.
export function pointInside(polygon: Point[]): Point {
  const mid = {
    x: polygon.reduce((s, p) => s + p.x, 0) / polygon.length,
    y: polygon.reduce((s, p) => s + p.y, 0) / polygon.length,
  }
  if (pointInPolygon(mid, polygon)) return mid
  const xs = polygon.map((p) => p.x)
  const ys = polygon.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let best = polygon[0]
  let bestGap = -1
  for (let i = 1; i < 20; i++) {
    for (let j = 1; j < 20; j++) {
      const p = { x: x0 + ((x1 - x0) * i) / 20, y: y0 + ((y1 - y0) * j) / 20 }
      if (!pointInPolygon(p, polygon)) continue
      const gap = Math.min(
        ...polygon.map((a, k) => segmentGap(p, a, polygon[(k + 1) % polygon.length])),
      )
      if (gap > bestGap) [best, bestGap] = [p, gap]
    }
  }
  return best
}

function segmentGap(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
