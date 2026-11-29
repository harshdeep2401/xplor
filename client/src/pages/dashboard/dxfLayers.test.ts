import { describe, expect, test } from 'vitest'
import type { DxfSummary } from '../../services/apiSchemas'
import { describeLayer, drawingSize, initialChoices, isCadFile, toMapping } from './dxfLayers'

const summary: DxfSummary = {
  layers: [
    { name: 'A-WALL', segments: 18, inserts: 0, texts: 0, guess: 'walls' },
    { name: 'A-DOOR', segments: 2, inserts: 1, texts: 0, guess: 'doors' },
    { name: 'NOTES', segments: 0, inserts: 0, texts: 1, guess: null },
  ],
  units: { header: 'mm', guess: 'mm' },
  size: { width: 8000, height: 5000 },
}

describe('dxfLayers', () => {
  test('a .dxf (any case) is a CAD file; images are not', () => {
    expect(isCadFile(new File([''], 'Plan.DXF'))).toBe(true)
    expect(isCadFile(new File([''], 'plan.png'))).toBe(false)
  })

  test('starts from the guesses and turns choices into the request’s mapping', () => {
    const choices = initialChoices(summary)
    expect(choices).toEqual({ 'A-WALL': 'walls', 'A-DOOR': 'doors', NOTES: 'ignore' })
    expect(toMapping({ ...choices, NOTES: 'labels' }, 'mm')).toEqual({
      walls: ['A-WALL'],
      doors: ['A-DOOR'],
      windows: [],
      labels: ['NOTES'],
      units: 'mm',
    })
  })

  test('says in words what a layer holds', () => {
    expect(describeLayer(summary.layers[0])).toBe('18 lines')
    expect(describeLayer(summary.layers[1])).toBe('2 lines · 1 block')
    expect(describeLayer({ ...summary.layers[2], inserts: 2, texts: 3 })).toBe('2 blocks · 3 texts')
    expect(describeLayer({ ...summary.layers[2], segments: 1, texts: 0 })).toBe('1 line')
    expect(describeLayer({ ...summary.layers[2], texts: 0 })).toBe('empty')
  })

  test('shows the drawing’s size in metres at the chosen units', () => {
    expect(drawingSize(summary, 'mm')).toBe('8.0 × 5.0 m')
    expect(drawingSize(summary, 'cm')).toBe('80 × 50 m')
    expect(drawingSize({ ...summary, size: { width: 40, height: 30 } }, 'ft')).toBe('12 × 9.1 m')
  })
})
