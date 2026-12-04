import type {
  RoomType,
  SceneAsset,
  SceneRoom,
  SceneV1,
  SceneWall,
  Vec2,
  Vec3,
} from '../converter/types'
import { assignAssetRooms } from '../converter/sceneAssets'
import { pointInPolygon, roomTypeFromShape } from '../converter/roomSemantics'
import { type Box, distanceToSegment, polygonArea } from './geometry'
import { type RoomSpace, place, boxOfPlacement } from './placement'
import { GROUPS, KITS, ROLES, fillsRole, type KitEntry, type Role } from './rules'
import { DEFAULT_STYLE, wallSolids } from '@xplor/home'
import type { Style } from '../catalog'
import type {
  CatalogItem,
  Placement,
  Recommender,
  RecommendInput,
  RoomSuggestions,
  Suggestion,
  SuggestionGroup,
} from './types'

// Rule-based recommender: each room type has a kit of roles (rules.ts). For
// every role the room is short of, pick the best-fitting catalog item and find
// it a spot (placement.ts). Score = role weight × share still missing, plus a
// bonus when the piece it goes with is already in the room. Pure + deterministic.

const DEFAULT_LIMIT = 8

// How well an item matches the home's style (P5.4, the user's answer: style
// first, then the simple kit, then other styles): 0 = the home's style, 1 =
// 'simple' (the Kenney kit; rows seeded before P5.1 carry no style and are
// Kenney too), 2 = another style. A home with no style is ranked as the
// default style (P5.6, the user's choice: modern), so its rooms get one
// consistent realistic look. Lower is picked first.
export function styleRank(item: CatalogItem, style: Style = DEFAULT_STYLE): number {
  if (item.styles.includes(style)) return 0
  if (item.styles.length === 0 || item.styles.includes('simple')) return 1
  return 2
}
const ANCHOR_BONUS = 0.15
const DOOR_HEIGHT_M = 2.1
// Kept clear on each side of a doorway so it can be walked through.
const DOOR_CLEARANCE_M = 0.9
// How far a window's zone reaches into the room past the wall's face (v2).
const WINDOW_ZONE_M = 0.35

// One piece to place: what it's for, its size, the room, the boxes of its
// anchor (existing or suggested) and of everything in the room by role.
export interface PlaceRequest {
  role: Role
  size: Vec3
  space: RoomSpace
  anchors: Box[]
  faceTargets: Vec2[]
  placed: Map<string, Box[]>
  // Must-haves the room still needs after this piece (v2 leaves them room).
  later: { role: Role; size: Vec3 }[]
  // Only a clean spot (v2); false = the least bad one will do.
  strict: boolean
  // An extra cost for a spot (v2): the AI editor's "near the window" or
  // "facing the TV" (P8.1). BREAK when the spot isn't what was asked for.
  prefer?: (box: Box) => number
}

// How a recommender places one piece. A placer that can be strict asks for a
// clean spot first (every variant), then for any spot for a must-have.
export interface Placer {
  canBeStrict: boolean
  place(request: PlaceRequest): Placement | null
}

// rules-v1: the first spot that fits, in a fixed order.
export const firstFitPlacer: Placer = {
  canBeStrict: false,
  place: (r) => place(r.role.mode, r.size, r.space, r.anchors, r.faceTargets),
}

// What an existing asset occupies, from its saved size and transform.
export function assetBox(asset: SceneAsset): Box | null {
  // Primitives are 1 m shapes; a model with no saved size can't be measured here.
  const size: Vec3 | null =
    asset.baseSize ?? (asset.kind === 'primitive' ? { x: 1, y: 1, z: 1 } : null)
  if (!size) return null
  const s = asset.transform.scale
  const p = asset.transform.position
  return {
    centre: { x: p.x, z: p.z },
    angle: asset.transform.rotation.y,
    hw: Math.abs((size.x * s.x) / 2),
    hd: Math.abs((size.z * s.z) / 2),
    y0: p.y,
    y1: p.y + Math.abs(size.y * s.y),
  }
}

// Windows: a zone across each (both sides of the wall) and its sill.
function windowZones(walls: SceneWall[]): RoomSpace['windows'] {
  const out: RoomSpace['windows'] = []
  for (const w of walls) {
    const dx = w.end.x - w.start.x
    const dz = w.end.z - w.start.z
    const len = Math.hypot(dx, dz)
    if (len < 1e-6 || w.curvature) continue
    for (const o of w.openings ?? []) {
      if (o.type !== 'window') continue
      out.push({
        zone: {
          centre: { x: w.start.x + dx * o.center, z: w.start.z + dz * o.center },
          angle: Math.atan2(-dz, dx),
          hw: o.width / 2,
          hd: w.thickness / 2 + WINDOW_ZONE_M,
          y0: 0,
          y1: 100,
        },
        sill: o.sillHeight ?? 0,
      })
    }
  }
  return out
}

// Doorways: a clear zone across each door (both sides of the wall), plus the
// door's centre and the normal pointing into each room for doormats.
function doorZones(walls: SceneWall[]): { zone: Box; at: Vec2; normal: Vec2 }[] {
  const out: { zone: Box; at: Vec2; normal: Vec2 }[] = []
  for (const w of walls) {
    const dx = w.end.x - w.start.x
    const dz = w.end.z - w.start.z
    const len = Math.hypot(dx, dz)
    if (len < 1e-6) continue
    for (const o of w.openings ?? []) {
      if (o.type !== 'door') continue
      const at = { x: w.start.x + dx * o.center, z: w.start.z + dz * o.center }
      // Box local x along the wall: angle whose "right" is the wall direction.
      const angle = Math.atan2(-dz, dx)
      out.push({
        zone: {
          centre: at,
          angle,
          hw: o.width / 2 + 0.05,
          hd: DOOR_CLEARANCE_M,
          y0: 0,
          y1: DOOR_HEIGHT_M,
        },
        at,
        normal: { x: -dz / len, z: dx / len },
      })
    }
  }
  return out
}

// A wall's solid pieces (the home's own rule, `wallSolids`: full height between
// its openings, below a window's sill, above every opening's head) as boxes.
export function wallBoxes(w: SceneWall): Box[] {
  const toPoint = (p: Vec2) => ({ x: p.x, y: p.z })
  const wall = {
    id: w.id,
    start: toPoint(w.start),
    end: toPoint(w.end),
    thickness: w.thickness,
    ...(w.curvature ? { curvature: w.curvature } : {}),
  }
  const openings = (w.openings ?? []).map((o) => ({
    id: o.id,
    type: o.type,
    wallId: w.id,
    offset: o.center,
    width: o.width,
    height: o.height,
    ...(o.sillHeight !== undefined ? { sillHeight: o.sillHeight } : {}),
  }))
  // Each piece is one thickened stretch of the wall's path: a rectangle.
  return wallSolids(wall, openings, w.height).map(({ footprint: [a, b, , d], bottom, top }) => {
    const along = { x: b.x - a.x, z: b.y - a.y }
    const across = { x: d.x - a.x, z: d.y - a.y }
    return {
      centre: { x: (b.x + d.x) / 2, z: (b.y + d.y) / 2 },
      angle: Math.atan2(-along.z, along.x),
      hw: Math.hypot(along.x, along.z) / 2,
      hd: Math.hypot(across.x, across.z) / 2,
      y0: bottom,
      y1: top,
    }
  })
}

// Does the wall reach into the room, past the margin its outline keeps (a stub
// sticking in, a wall the room's outline runs across)? The room's own walls
// lie on its outline and are kept clear of by `wallMargin` already.
function reachesInto(w: SceneWall, polygon: Vec2[], margin: number): boolean {
  const len = Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z)
  const steps = Math.max(1, Math.ceil(len / 0.1))
  // The curve's middle sits `curvature` off the chord's; close enough to sample.
  const bulge = (w.curvature ?? 0) / 2
  const n = len > 0 ? { x: -(w.end.z - w.start.z) / len, z: (w.end.x - w.start.x) / len } : null
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const off = n ? bulge * 4 * t * (1 - t) : 0
    const p = {
      x: w.start.x + (w.end.x - w.start.x) * t + (n?.x ?? 0) * off,
      z: w.start.z + (w.end.z - w.start.z) * t + (n?.z ?? 0) * off,
    }
    if (!pointInPolygon(p, polygon)) continue
    let clear = true
    for (let k = 0; k < polygon.length && clear; k++)
      clear = distanceToSegment(p, polygon[k], polygon[(k + 1) % polygon.length]) > margin
    if (clear) return true
  }
  return false
}

function roomSpace(
  scene: SceneV1,
  room: SceneRoom,
  obstacles: Box[],
  doors: ReturnType<typeof doorZones>,
  windows: RoomSpace['windows'],
): RoomSpace {
  const walls = scene.walls
  const maxThickness = walls.reduce((m, w) => Math.max(m, w.thickness), 0.1)
  const ceiling = walls.reduce((m, w) => Math.max(m, w.height), 0) || 2.8
  const wallMargin = maxThickness / 2 + 0.02
  // Walls inside the room's outline are in the way like furniture (P6.3: the
  // home refused a few suggestions, and whole sets, as "inside a wall").
  const inner = walls
    .filter((w) => reachesInto(w, room.floorPolygon, wallMargin))
    .flatMap(wallBoxes)
  return {
    polygon: room.floorPolygon,
    wallMargin,
    ceiling,
    obstacles: [...obstacles, ...inner],
    zones: doors.map((d) => d.zone),
    windows,
    // A door counts for this room if a step inside from it lands in the room; the
    // normal is flipped to point inwards.
    doors: doors.flatMap((d) => {
      const probe = (n: Vec2) => ({ x: d.at.x + n.x * 0.3, z: d.at.z + n.z * 0.3 })
      const inside = (p: Vec2) => pointInPolygon(p, room.floorPolygon)
      if (inside(probe(d.normal))) return [{ at: d.at, inward: d.normal }]
      const flipped = { x: -d.normal.x, z: -d.normal.z }
      if (inside(probe(flipped))) return [{ at: d.at, inward: flipped }]
      return []
    }),
  }
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`
}

export const ROOM_WORDS: Record<string, string> = {
  living: 'living room',
  bedroom: 'bedroom',
  kitchen: 'kitchen',
  dining: 'dining room',
  bathroom: 'bathroom',
  office: 'office',
  hallway: 'hallway',
  other: 'room',
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const rankIn = (order: string[], role: string) => {
  const i = order.indexOf(role)
  return i < 0 ? order.length : i
}

function reasonFor(
  role: Role,
  roomWord: string,
  need: number,
  have: number,
  anchorHere: string | null,
): string {
  if (anchorHere) {
    const verb =
      role.mode.kind === 'on'
        ? 'For the'
        : role.mode.kind === 'above'
          ? 'Above the'
          : 'Goes with the'
    return `${verb} ${anchorHere}.`
  }
  if (need > 1)
    return `${capitalise(article(roomWord))} this size suits ${need} ${role.label}s — ${have} so far.`
  return `${capitalise(article(roomWord))} usually has ${article(role.label)}.`
}

// "Bed, 2 nightstands, 2 table lamps and a wardrobe.", in `order` (roles).
export function groupReason(pieces: { role: string }[], order: string[] = []): string {
  const counts = new Map<string, number>()
  const sorted = [...pieces].sort((a, b) => rankIn(order, a.role) - rankIn(order, b.role))
  for (const p of sorted) counts.set(p.role, (counts.get(p.role) ?? 0) + 1)
  // The first piece reads "Bed", the others "a wardrobe".
  const words = [...counts].map(([role, n], i) => {
    const label = ROLES[role]?.label ?? role
    return n > 1 ? `${n} ${label}s` : i === 0 ? label : article(label)
  })
  const list =
    words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]
  return `${capitalise(list)}.`
}

interface Chosen {
  item: CatalogItem
  placement: Placement
  anchorLabel: string | null
  anchorIsExisting: boolean
}

function recommendRoom(
  scene: SceneV1,
  room: SceneRoom,
  catalog: CatalogItem[],
  byId: Map<string, CatalogItem>,
  allBoxes: Box[],
  doors: ReturnType<typeof doorZones>,
  windows: RoomSpace['windows'],
  limit: number,
  style: Style | undefined,
  placer: Placer,
): RoomSuggestions {
  const area = room.area ?? Math.abs(polygonArea(room.floorPolygon))
  const type = room.type ?? roomTypeFromShape(room.floorPolygon, area)
  const roomWord = ROOM_WORDS[type] ?? 'room'
  const kit = KITS[type]

  // What this room already has, per role, with their boxes (for anchoring).
  const present = (scene.assets ?? []).filter((a) => a.roomId === room.id)
  const existing = new Map<string, Box[]>()
  const counts = new Map<string, number>()
  for (const entry of kit) {
    const role = ROLES[entry.role]
    for (const a of present) {
      const item = a.catalogId ? byId.get(a.catalogId) : undefined
      if (!item || !fillsRole(item, role)) continue
      counts.set(role.id, (counts.get(role.id) ?? 0) + 1)
      const box = assetBox(a)
      if (box) existing.set(role.id, [...(existing.get(role.id) ?? []), box])
    }
  }

  // The catalog items that fill an entry's role here, best first.
  const variantCache = new Map<KitEntry, CatalogItem[]>()
  const variantsOf = (entry: KitEntry): CatalogItem[] => {
    const known = variantCache.get(entry)
    if (known) return known
    const list = catalog
      .filter((item) => item.dimensions && fillsRole(item, ROLES[entry.role], type))
      .map((item, i) => ({
        item,
        i,
        pref: entry.prefer?.(item, area) ?? 0,
        rank: styleRank(item, style),
      }))
      .filter((v) => v.pref >= 0)
      .sort((a, b) => a.rank - b.rank || b.pref - a.pref || a.i - b.i)
      .map((v) => v.item)
    variantCache.set(entry, list)
    return list
  }

  // The must-haves of `entries` after `index`, by their smallest variant: a
  // strict placer leaves them room.
  const laterOf = (entries: KitEntry[], index: number) =>
    entries.slice(index + 1).flatMap((next) => {
      if (!next.mustHave || next.count(area) <= (counts.get(next.role) ?? 0)) return []
      const smallest = variantsOf(next)
        .map((v) => v.dimensions!)
        .sort((a, b) => a.x * a.z - b.x * b.z)[0]
      return smallest ? [{ role: ROLES[next.role], size: smallest }] : []
    })

  // Place one piece of `entry` in `space`, next to what's in `placed` (which
  // it joins). `first` = the item an earlier piece of the role took (a pair of
  // matching nightstands), tried first.
  const placeOne = (
    entry: KitEntry,
    later: PlaceRequest['later'],
    space: RoomSpace,
    placed: Map<string, Box[]>,
    mustHave: boolean,
    first?: CatalogItem,
  ): Chosen | null => {
    const role = ROLES[entry.role]
    let variants = variantsOf(entry)
    if (first) variants = [first, ...variants.filter((v) => v !== first)]
    if (!variants.length) return null
    const anchorBoxes = role.anchor ? (placed.get(role.anchor) ?? []) : []
    const faceTargets =
      role.mode.kind === 'wall' && role.mode.faceRole
        ? (placed.get(role.mode.faceRole) ?? []).map((b) => b.centre)
        : []
    // Needs something to stand on / face, and nothing's there: not yet.
    if (
      (role.mode.kind === 'on' || role.mode.kind === 'around' || role.mode.kind === 'front') &&
      !anchorBoxes.length
    ) {
      return null
    }
    // First variant that fits somewhere wins; the rest are alternatives. A
    // strict placer wants a clean spot for some variant first; a must-have
    // then takes any spot.
    const passes = placer.canBeStrict && mustHave ? [true, false] : [placer.canBeStrict]
    for (const strict of passes) {
      for (const item of variants) {
        const placement = placer.place({
          role,
          size: item.dimensions!,
          space,
          anchors: anchorBoxes,
          faceTargets,
          placed,
          later,
          strict,
        })
        if (!placement) continue
        const anchorRole = role.anchor && anchorBoxes.length ? ROLES[role.anchor] : null
        const anchorIsExisting = !!role.anchor && (counts.get(role.anchor) ?? 0) > 0
        // Later roles can anchor on this piece (the TV on the suggested stand).
        placed.set(role.id, [
          ...(placed.get(role.id) ?? []),
          boxOfPlacement(placement, item.dimensions!),
        ])
        return {
          item,
          placement,
          anchorIsExisting,
          anchorLabel: anchorRole
            ? `${anchorIsExisting ? '' : 'suggested '}${anchorRole.label}`
            : null,
        }
      }
    }
    return null
  }

  const suggestionOf = (entry: KitEntry, chosen: Chosen, need: number, have: number) => {
    const role = ROLES[entry.role]
    const variants = variantsOf(entry)
    return {
      item: chosen.item,
      score:
        Math.round(
          (entry.weight * ((need - have) / need) + (chosen.anchorIsExisting ? ANCHOR_BONUS : 0)) *
            1000,
        ) / 1000,
      role: role.id,
      reason: reasonFor(role, roomWord, need, have, chosen.anchorLabel),
      placement: chosen.placement,
      alternatives: variants
        .filter((v) => v !== chosen.item)
        .slice(0, 3)
        .map((v) => v.id),
    }
  }

  // Single pieces: one per role the room is short of, each placed around the
  // ones before it.
  const space = roomSpace(scene, room, allBoxes, doors, windows)
  const placed = new Map(existing)
  const suggestions: Suggestion[] = []
  for (const [index, entry] of kit.entries()) {
    const need = entry.count(area)
    const have = counts.get(entry.role) ?? 0
    if (need <= have) continue
    const chosen = placeOne(entry, laterOf(kit, index), space, placed, !!entry.mustHave)
    if (chosen) suggestions.push(suggestionOf(entry, chosen, need, have))
  }
  suggestions.sort((a, b) => b.score - a.score)

  // Groups (P6.2): every piece of the set, as many as the room wants of each
  // role, placed in a space of their own (they are added together, and the
  // singles are asked for again afterwards). The room's groups share it, so a
  // dining corner is placed around the kitchen's fittings.
  const groupSpace = roomSpace(scene, room, allBoxes, doors, windows)
  const groupPlaced = new Map(existing)
  const groups: SuggestionGroup[] = []
  for (const def of GROUPS[type]) {
    const counted = new Map(def.roles.map((r) => [r.role, r.count]))
    const members = kit.filter((e) => counted.has(e.role))
    const pieces: Suggestion[] = []
    let missing = false
    for (const [index, entry] of members.entries()) {
      const need = (counted.get(entry.role) ?? entry.count)(area)
      const have = counts.get(entry.role) ?? 0
      const later = laterOf(members, index)
      let first: CatalogItem | undefined
      for (let k = 0; k < need - have; k++) {
        // Only the first of a role is a must-have: a sixth chair isn't.
        const mustHave = k === 0 && !!entry.mustHave
        const chosen = placeOne(entry, later, groupSpace, groupPlaced, mustHave, first)
        if (!chosen) {
          if (mustHave) missing = true
          break
        }
        first ??= chosen.item
        pieces.push(suggestionOf(entry, chosen, need, have))
      }
    }
    if (missing || pieces.length < 2) continue
    groups.push({
      id: def.id,
      label: def.label,
      reason: groupReason(
        pieces,
        def.roles.map((r) => r.role),
      ),
      score: Math.max(...pieces.map((p) => p.score)),
      pieces,
    })
  }
  groups.sort((a, b) => b.score - a.score)

  const out: RoomSuggestions = {
    roomId: room.id,
    type,
    area: Math.round(area * 100) / 100,
    groups,
    suggestions: suggestions.slice(0, limit),
  }
  if (room.name) out.name = room.name
  return out
}

// One room ready to place pieces in one at a time (the AI editor, P8.1): its
// type, floor area and space (its outline, everything in the way, doorways and
// windows), as a recommender sees them. Null when the scene has no such room.
export interface RoomForPlacing {
  type: RoomType
  area: number
  space: RoomSpace
}

export function roomForPlacing(scene: SceneV1, roomId: string): RoomForPlacing | null {
  const withRooms = assignAssetRooms(scene)
  const room = withRooms.rooms?.find((r) => r.id === roomId)
  if (!room) return null
  const area = room.area ?? Math.abs(polygonArea(room.floorPolygon))
  const boxes = (withRooms.assets ?? []).map(assetBox).filter((b): b is Box => b !== null)
  return {
    type: room.type ?? roomTypeFromShape(room.floorPolygon, area),
    area,
    space: roomSpace(
      withRooms,
      room,
      boxes,
      doorZones(withRooms.walls),
      windowZones(withRooms.walls),
    ),
  }
}

// A rules recommender: the kits and roles of rules.ts, placed by `placer`.
export function rulesRecommender(name: string, placer: Placer): Recommender {
  return {
    name,
    recommend({
      scene,
      catalog,
      roomId,
      limit = DEFAULT_LIMIT,
      style,
    }: RecommendInput): RoomSuggestions[] {
      const withRooms = assignAssetRooms(scene)
      const byId = new Map(catalog.map((c) => [c.id, c]))
      const boxes = (withRooms.assets ?? []).map(assetBox).filter((b): b is Box => b !== null)
      const doors = doorZones(withRooms.walls)
      const windows = windowZones(withRooms.walls)
      return (withRooms.rooms ?? [])
        .filter((r) => !roomId || r.id === roomId)
        .map((room) =>
          recommendRoom(
            withRooms,
            room,
            catalog,
            byId,
            boxes,
            doors,
            windows,
            limit,
            style,
            placer,
          ),
        )
    },
  }
}

export const ruleBasedRecommender: Recommender = rulesRecommender('rules-v1', firstFitPlacer)
