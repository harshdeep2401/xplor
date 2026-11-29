// What a DXF holds, for the user to choose from before importing: its layers
// (what is on each, and the role its name suggests) and its units. Pure.
import type { DxfDrawing, Pt } from './read'

export const DXF_UNITS = ['mm', 'cm', 'm', 'in', 'ft'] as const
export type DxfUnit = (typeof DXF_UNITS)[number]
export type LayerRole = 'walls' | 'doors' | 'windows' | 'labels'

// Metres per drawing unit.
export const METRES_PER: Record<DxfUnit, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  in: 0.0254,
  ft: 0.3048,
}

// $INSUNITS codes we understand (AutoCAD's table); others are treated as unknown.
const INSUNITS: Record<number, DxfUnit> = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' }

// Layer names, as CAD programs and languages name them. Checked in this order,
// so "A-WALL-DOOR" is a door layer.
const ROLE_NAMES: [LayerRole, RegExp][] = [
  ['doors', /door|t[üu]e?r|porte|puerta|porta|ovi/i],
  ['windows', /window|fenster|fen[eê]tre|ventana|finestra|ikkuna|glaz/i],
  ['walls', /wall|wand|mur|muro|parete|sein/i],
  ['labels', /text|txt|anno|label|room|name|iden/i],
]

export interface LayerSummary {
  name: string
  segments: number
  inserts: number
  texts: number
  // The role its name and content suggest, or null.
  guess: LayerRole | null
}

export interface DxfSummary {
  layers: LayerSummary[]
  units: {
    header: DxfUnit | null // from $INSUNITS
    guess: DxfUnit // the header's, else from the drawing's size
  }
  // The drawing's extent in its own units.
  size: { width: number; height: number }
}

export function summarize(drawing: DxfDrawing): DxfSummary {
  const layers = new Map<string, LayerSummary>()
  const layer = (name: string) => {
    let l = layers.get(name)
    if (!l) {
      l = { name, segments: 0, inserts: 0, texts: 0, guess: null }
      layers.set(name, l)
    }
    return l
  }
  for (const s of drawing.segments) layer(s.layer).segments++
  for (const i of drawing.inserts) layer(i.layer).inserts++
  for (const t of drawing.texts) layer(t.layer).texts++
  for (const l of layers.values()) l.guess = guessRole(l)

  const size = extentOf(drawing.segments.flatMap((s) => [s.a, s.b]))
  const header = INSUNITS[drawing.insUnits] ?? null
  return {
    layers: [...layers.values()].sort((a, b) => a.name.localeCompare(b.name)),
    units: { header, guess: header ?? guessUnits(Math.max(size.width, size.height)) },
    size,
  }
}

// A role only when the layer holds what that role needs.
function guessRole(l: LayerSummary): LayerRole | null {
  for (const [role, re] of ROLE_NAMES) {
    if (!re.test(l.name)) continue
    if (role === 'walls' && l.segments > 0) return role
    if ((role === 'doors' || role === 'windows') && l.inserts > 0) return role
    if (role === 'labels' && l.texts > 0) return role
  }
  return null
}

// A home is roughly 5-50 m across: thousands of units = mm, hundreds = cm,
// tens = m. The user sees the guess and can change it.
export function guessUnits(extent: number): DxfUnit {
  if (extent > 2000) return 'mm'
  if (extent > 200) return 'cm'
  return 'm'
}

export function extentOf(points: Pt[]): { width: number; height: number } {
  const b = boundsOf(points)
  return b ? { width: b.maxX - b.minX, height: b.maxY - b.minY } : { width: 0, height: 0 }
}

// A loop, not Math.min(...xs): a drawing can hold more points than a call has
// room for arguments.
export function boundsOf(
  points: Pt[],
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (points.length === 0) return null
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}
