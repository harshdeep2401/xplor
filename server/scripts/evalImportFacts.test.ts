import { describe, expect, test } from 'vitest'
import { evalImport, importFacts } from './evalImportFacts'

// A 400 x 300 px box (10 x 7.5 m at the default 40 px/m).
const box = {
  walls: [
    { id: 'w1', startX: 0, startY: 0, endX: 400, endY: 0, thickness: 10 },
    { id: 'w2', startX: 400, startY: 0, endX: 400, endY: 300, thickness: 10 },
    { id: 'w3', startX: 400, startY: 300, endX: 0, endY: 300, thickness: 10 },
    { id: 'w4', startX: 0, startY: 300, endX: 0, endY: 0, thickness: 10 },
  ],
  doors: [{ id: 'far', x: 1000, y: 1000, width: 36 }],
  windows: [
    { id: 'ok', x: 200, y: 2, width: 80 },
    { id: 'wide', x: 300, y: 300, width: 300 },
  ],
}

describe('importFacts', () => {
  test('reports the stored plan in image pixels', () => {
    const facts = importFacts(box)!
    expect(facts.walls).toHaveLength(4)
    expect(facts.walls[0]).toEqual([0, 0, 400, 0, 10])
    expect(facts.rooms).toHaveLength(1)
    expect(facts.rooms[0].type).toBe('living') // 75 m², no label
    expect(facts.rooms[0].points).toHaveLength(4)
  })

  test('keeps openings that reach a wall, fitted onto it', () => {
    const facts = importFacts(box)!
    // The far door found no wall within reach and was dropped by the bridge.
    expect(facts.openings.map((o) => o.type)).toEqual(['window', 'window'])
    const ok = facts.openings.find((o) => o.width === 80)!
    expect(ok).toMatchObject({ x: 200, y: 0, fits: true })
    // Overhanging the wall's end by 50 px: slid back inside (fitOpenings).
    expect(facts.openings.find((o) => o.width === 300)).toMatchObject({ x: 250, fits: true })
  })

  test('null for a detection that breaks its contract', () => {
    expect(importFacts({ walls: [{ id: 'w1' }] })).toBeNull()
  })
})

describe('evalImport', () => {
  test('runs every plan and types the room names', () => {
    const out = evalImport({ detections: { a: box, b: {} }, roomNames: ['Bath', 'Outdoor'] })
    expect(out.plans.a?.walls).toHaveLength(4)
    expect(out.plans.b).toEqual({ walls: [], openings: [], rooms: [] })
    expect(out.roomNameTypes).toEqual({ Bath: 'bathroom', Outdoor: null })
  })
})
