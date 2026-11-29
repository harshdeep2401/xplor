// A DXF file -> the plain pieces the import needs, in the drawing's own units
// (x right, y UP, as CAD draws): line segments, one record per inserted block
// (doors and windows are blocks), and texts. Parsing is done by the `dxf`
// package; its untyped output is checked with Zod here, and anything we don't
// use (hatches, dimensions, splines, arcs outside blocks...) is ignored.
//
// Blocks: `dxf` flattens every INSERT into its block's entities, each carrying
// the transforms (insert point, scale, rotation) from the inside out and the
// INSERT's layer. Applying them gives world coordinates; entities that share
// the same transforms and layer came from one INSERT.
import { Helper } from 'dxf'
import { z } from 'zod'
import { UnprocessableError } from '../../errors'
import { boundsOf } from './summary'

export interface Pt {
  x: number
  y: number
}
export interface Segment {
  layer: string
  a: Pt
  b: Pt
}
// One inserted block: where its drawing's middle lands and how long it is
// along its longer side (a door block's leaf + swing is a square of the door
// width; a window block is as long as the window).
export interface Insert {
  layer: string
  centre: Pt
  width: number
}
export interface Text {
  layer: string
  at: Pt
  text: string
}
export interface DxfDrawing {
  // $INSUNITS from the header (0 or absent = unitless).
  insUnits: number
  segments: Segment[]
  inserts: Insert[]
  texts: Text[]
}

const num = z.number().finite()
const point = z.object({ x: num, y: num })
const transform = z.object({
  x: num.optional(),
  y: num.optional(),
  scaleX: num.optional(),
  scaleY: num.optional(),
  rotation: num.optional(),
  extrusionZ: num.optional(),
})
const base = { layer: z.string().default('0'), transforms: z.array(transform).default([]) }
const entity = z.discriminatedUnion('type', [
  z.object({ type: z.literal('LINE'), start: point, end: point, ...base }),
  z.object({
    type: z.enum(['LWPOLYLINE', 'POLYLINE']),
    vertices: z.array(point),
    closed: z.boolean().optional(),
    ...base,
  }),
  z.object({
    type: z.literal('ARC'),
    x: num,
    y: num,
    r: num,
    startAngle: num,
    endAngle: num,
    ...base,
  }),
  z.object({ type: z.literal('CIRCLE'), x: num, y: num, r: num, ...base }),
  z.object({ type: z.enum(['TEXT', 'MTEXT']), x: num, y: num, string: z.string(), ...base }),
])
type Entity = z.infer<typeof entity>
type Transform = z.infer<typeof transform>
const KNOWN = new Set(['LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC', 'CIRCLE', 'TEXT', 'MTEXT'])
const header = z.object({ insUnits: num.optional() }).passthrough()

// Points along an arc used to measure a block's extent.
const ARC_SAMPLES = 16

export function readDxf(contents: string): DxfDrawing {
  if (contents.startsWith('AutoCAD Binary DXF')) {
    throw new UnprocessableError(
      'This is a binary DXF. Save the plan as an ASCII (text) DXF in your CAD program and upload that.',
      'DXF_BINARY',
    )
  }
  let helper: Helper
  let raw: unknown
  try {
    helper = new Helper(contents)
    raw = helper.denormalised
  } catch {
    throw new UnprocessableError('This file could not be read as a DXF drawing.', 'INVALID_DXF')
  }
  const list = z.array(z.unknown()).safeParse(raw)
  if (!list.success) {
    throw new UnprocessableError('This file could not be read as a DXF drawing.', 'INVALID_DXF')
  }
  const entities: Entity[] = []
  for (const item of list.data) {
    const type = (item as { type?: unknown } | null)?.type
    if (typeof type !== 'string' || !KNOWN.has(type)) continue
    const parsed = entity.safeParse(item)
    if (parsed.success) entities.push(parsed.data)
  }
  const head = header.safeParse((helper.parsed as { header?: unknown } | null)?.header ?? {})

  const drawing: DxfDrawing = {
    insUnits: head.success ? (head.data.insUnits ?? 0) : 0,
    segments: [],
    inserts: [],
    texts: [],
  }
  const groups = new Map<string, { layer: string; transforms: Transform[]; points: Pt[] }>()
  for (const e of entities) {
    const world = (p: Pt) => applyTransforms(p, e.transforms)
    for (const [a, b] of localSegments(e)) {
      drawing.segments.push({ layer: e.layer, a: world(a), b: world(b) })
    }
    if (e.type === 'TEXT' || e.type === 'MTEXT') {
      const text = e.type === 'MTEXT' ? plainMtext(e.string) : e.string.trim()
      if (text) drawing.texts.push({ layer: e.layer, at: world(e), text })
    }
    if (e.transforms.length > 0) {
      const key = `${e.layer}|${JSON.stringify(e.transforms)}`
      const group = groups.get(key) ?? { layer: e.layer, transforms: e.transforms, points: [] }
      group.points.push(...localPoints(e))
      groups.set(key, group)
    }
  }
  for (const g of groups.values()) {
    const box = boundsOf(g.points)
    if (!box) continue
    const { minX, maxX, minY, maxY } = box
    const sx = g.transforms.reduce((k, t) => k * Math.abs(t.scaleX ?? 1), 1)
    const sy = g.transforms.reduce((k, t) => k * Math.abs(t.scaleY ?? 1), 1)
    drawing.inserts.push({
      layer: g.layer,
      centre: applyTransforms({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, g.transforms),
      width: Math.max((maxX - minX) * sx, (maxY - minY) * sy),
    })
  }
  return drawing
}

// The straight pieces of an entity, in its own (block-local) coordinates.
// Polyline bulges (arc segments) are taken as their chords.
function localSegments(e: Entity): [Pt, Pt][] {
  if (e.type === 'LINE') return [[e.start, e.end]]
  if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
    const v = e.vertices
    const pairs: [Pt, Pt][] = []
    for (let i = 1; i < v.length; i++) pairs.push([v[i - 1], v[i]])
    if (e.closed && v.length > 2) pairs.push([v[v.length - 1], v[0]])
    return pairs
  }
  return []
}

// Points that outline an entity (block-local), to measure a block's extent.
function localPoints(e: Entity): Pt[] {
  switch (e.type) {
    case 'LINE':
      return [e.start, e.end]
    case 'LWPOLYLINE':
    case 'POLYLINE':
      return e.vertices
    case 'ARC': {
      let sweep = e.endAngle - e.startAngle
      if (sweep <= 0) sweep += 2 * Math.PI
      return Array.from({ length: ARC_SAMPLES + 1 }, (_, i) => {
        const a = e.startAngle + (sweep * i) / ARC_SAMPLES
        return { x: e.x + e.r * Math.cos(a), y: e.y + e.r * Math.sin(a) }
      })
    }
    case 'CIRCLE':
      return [
        { x: e.x - e.r, y: e.y - e.r },
        { x: e.x + e.r, y: e.y + e.r },
      ]
    default:
      return [] // texts don't size a block
  }
}

// The transforms `dxf` attaches, innermost first: scale, rotate (degrees),
// move; a negative Z extrusion mirrors x (as the package's own renderer does).
function applyTransforms(p: Pt, transforms: Transform[]): Pt {
  let { x, y } = p
  for (const t of transforms) {
    x *= t.scaleX ?? 1
    y *= t.scaleY ?? 1
    if (t.rotation) {
      const a = (t.rotation * Math.PI) / 180
      ;[x, y] = [x * Math.cos(a) - y * Math.sin(a), y * Math.cos(a) + x * Math.sin(a)]
    }
    x += t.x ?? 0
    y += t.y ?? 0
    if (t.extrusionZ === -1) x = -x
  }
  return { x, y }
}

// MTEXT carries inline formatting ({\fArial|b0;...}, \P new paragraph, \H2.5;
// height...): keep the words.
export function plainMtext(s: string): string {
  return s
    .replace(/\\P/g, ' ')
    .replace(/\\~/g, ' ')
    .replace(/\\[A-Za-z][^;\\{}]*;/g, '')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
