// What the AI editor's model sees of a home (P8): a short text listing rooms,
// the furniture in each and their windows and doors, under short ids (r1, i1,
// o1), never the document itself. Short ids cost few tokens and can't be
// mistaken for each other; `refs` maps them back to the document's ids.
import {
  levelRooms,
  pointAlongWall,
  pointInPolygon,
  STYLE_NAMES,
  type HomeV1,
  type Item,
  type Level,
  type Opening,
  type RoomFact,
  type Wall,
} from '@xplor/home'
import type { KnownRefs } from './intent'

export interface HomeSummary {
  text: string
  // Short id -> document id (rooms: levelRooms' ids).
  refs: { items: Map<string, string>; rooms: Map<string, string>; openings: Map<string, string> }
  levelId: string
}

export interface SummaryOptions {
  // What the user has selected in the editor (document ids), so "this" means it.
  selectedItemId?: string
  selectedRoomId?: string
}

// The first level only: homes have one floor until multi-floor work.
export function summarizeHome(home: HomeV1, options: SummaryOptions = {}): HomeSummary {
  const level = home.levels[0]
  const rooms = levelRooms(level)
  const refs: HomeSummary['refs'] = { items: new Map(), rooms: new Map(), openings: new Map() }
  const short = <K extends keyof HomeSummary['refs']>(kind: K, prefix: string, id: string) => {
    const map = refs[kind]
    const alias = `${prefix}${map.size + 1}`
    map.set(alias, id)
    return alias
  }
  const itemAlias = new Map(level.items.map((item) => [item.id, short('items', 'i', item.id)]))
  const roomAlias = new Map(rooms.map((room) => [room.id, short('rooms', 'r', room.id)]))
  const openingAlias = new Map(level.openings.map((o) => [o.id, short('openings', 'o', o.id)]))
  const openingRooms = level.openings.map((o) => ({
    opening: o,
    rooms: roomsBeside(o, level, rooms),
  }))

  const lines: string[] = [`Style: ${home.style ? STYLE_NAMES[home.style] : 'none'}`, 'Rooms:']
  if (rooms.length === 0) lines.push('(no rooms: the plan has no closed walls)')
  for (const room of rooms) {
    const title = room.name ? `"${room.name}" (${room.type}` : `unnamed (${room.type}`
    lines.push(`${roomAlias.get(room.id)} ${title}, ${room.area.toFixed(0)} m²)`)
    const items = level.items.filter((i) => room.itemIds.includes(i.id))
    lines.push(
      `  items: ${items.map((i) => `${itemAlias.get(i.id)} ${itemName(i)}`).join('; ') || 'none'}`,
    )
    const here = openingRooms.filter((o) => o.rooms.includes(room))
    const windows = here
      .filter((o) => o.opening.type === 'window')
      .map((o) => openingAlias.get(o.opening.id))
    const doors = here
      .filter((o) => o.opening.type === 'door')
      .map(({ opening, rooms: beside }) => {
        const other = beside.find((r) => r !== room)
        return `${openingAlias.get(opening.id)}${other ? ` to ${roomAlias.get(other.id)}` : ' outside'}`
      })
    if (windows.length) lines.push(`  windows: ${windows.join(', ')}`)
    if (doors.length) lines.push(`  doors: ${doors.join(', ')}`)
  }
  const inRoom = new Set(rooms.flatMap((r) => r.itemIds))
  const outside = level.items.filter((i) => !inRoom.has(i.id))
  if (outside.length) {
    lines.push(
      `Outside rooms: ${outside.map((i) => `${itemAlias.get(i.id)} ${itemName(i)}`).join('; ')}`,
    )
  }
  const selected = [
    options.selectedItemId && itemAlias.get(options.selectedItemId),
    options.selectedRoomId && roomAlias.get(options.selectedRoomId),
  ].filter(Boolean)
  lines.push(`Selected: ${selected.join(', ') || 'nothing'}`)
  return { text: lines.join('\n'), refs, levelId: level.id }
}

export const knownRefs = (summary: HomeSummary): KnownRefs => ({
  items: new Set(summary.refs.items.keys()),
  rooms: new Set(summary.refs.rooms.keys()),
  openings: new Set(summary.refs.openings.keys()),
})

// Its own name, else its model file's ("chair.glb" -> "chair").
export function itemName(item: Item): string {
  const name = item.name?.trim()
  if (name) return name
  const file = item.source.split(/[/\\]/).pop() ?? item.source
  return file.replace(/\.[a-z0-9]+$/i, '') || item.kind
}

// The rooms on either side of an opening (one for an outside wall, two for a
// door between rooms): points just off the wall at the opening's middle.
export function roomsBeside(opening: Opening, level: Level, rooms: RoomFact[]): RoomFact[] {
  const wall = level.walls.find((w) => w.id === opening.wallId)
  if (!wall) return []
  const sides = sidePoints(wall, opening.offset)
  return rooms.filter((room) => sides.some((p) => pointInPolygon(p, room.polygon)))
}

function sidePoints(wall: Wall, t: number) {
  const step = 0.01
  const a = pointAlongWall(wall, Math.max(0, t - step))
  const b = pointAlongWall(wall, Math.min(1, t + step))
  const mid = pointAlongWall(wall, t)
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const off = wall.thickness / 2 + 0.2
  const nx = (-(b.y - a.y) / len) * off
  const ny = ((b.x - a.x) / len) * off
  return [
    { x: mid.x + nx, y: mid.y + ny },
    { x: mid.x - nx, y: mid.y - ny },
  ]
}
