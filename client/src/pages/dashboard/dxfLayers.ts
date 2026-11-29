import type { DxfRole, DxfSummary, DxfUnit } from '../../services/apiSchemas'

// What the user says a CAD layer holds (P1.5); "ignore" leaves it out.
export type LayerChoice = DxfRole | 'ignore'

export const CHOICE_LABELS: Record<LayerChoice, string> = {
  walls: 'Walls',
  doors: 'Doors',
  windows: 'Windows',
  labels: 'Room names',
  ignore: 'Leave out',
}

export const UNIT_LABELS: Record<DxfUnit, string> = {
  mm: 'Millimetres',
  cm: 'Centimetres',
  m: 'Metres',
  in: 'Inches',
  ft: 'Feet',
}

export interface DxfMapping {
  walls: string[]
  doors: string[]
  windows: string[]
  labels: string[]
  units: DxfUnit
}

export const isCadFile = (file: File): boolean => file.name.toLowerCase().endsWith('.dxf')

// Start from what each layer's name suggests.
export function initialChoices(summary: DxfSummary): Record<string, LayerChoice> {
  return Object.fromEntries(summary.layers.map((l) => [l.name, l.guess ?? 'ignore']))
}

export function toMapping(choices: Record<string, LayerChoice>, units: DxfUnit): DxfMapping {
  const pick = (role: DxfRole) =>
    Object.entries(choices)
      .filter(([, choice]) => choice === role)
      .map(([name]) => name)
  return {
    walls: pick('walls'),
    doors: pick('doors'),
    windows: pick('windows'),
    labels: pick('labels'),
    units,
  }
}

// "18 lines · 1 block · 2 texts": what is on a layer, in words.
export function describeLayer(layer: DxfSummary['layers'][number]): string {
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '')
  return (
    [
      part(layer.segments, 'line', 'lines'),
      part(layer.inserts, 'block', 'blocks'),
      part(layer.texts, 'text', 'texts'),
    ]
      .filter(Boolean)
      .join(' · ') || 'empty'
  )
}

// How big the drawing is in the chosen units, so a wrong choice shows: a
// home is roughly 5-50 m across.
export function drawingSize(summary: DxfSummary, units: DxfUnit): string {
  const metres = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 }[units]
  const w = summary.size.width * metres
  const h = summary.size.height * metres
  const fmt = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1))
  return `${fmt(w)} × ${fmt(h)} m`
}
