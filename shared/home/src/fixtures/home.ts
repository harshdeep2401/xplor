// Test fixtures: small homes in metres.
import { emptyHome, FIRST_LEVEL_ID } from '../legacy'
import type { HomeV1, Item, Level, Wall } from '../types'

export const L = FIRST_LEVEL_ID

export const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Wall => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 0.2,
})

// A closed 4 m x 3 m room with corners at (0,0) and (4,3): w1 top, w2 right,
// w3 bottom, w4 left.
export const room4x3 = (): Wall[] => [
  wall('w1', 0, 0, 4, 0),
  wall('w2', 4, 0, 4, 3),
  wall('w3', 4, 3, 0, 3),
  wall('w4', 0, 3, 0, 0),
]

// A 2 m wide (x), 0.9 m deep (plan y), 0.8 m tall box standing on the floor.
export const sofa = (id: string, x: number, y: number, extra: Partial<Item> = {}): Item => ({
  id,
  name: 'Sofa',
  kind: 'model',
  source: '/furniture/sofa.glb',
  baseSize: { x: 2, y: 0.8, z: 0.9 },
  position: { x, y, elevation: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
  ...extra,
})

export function home(level: Partial<Level> = {}): HomeV1 {
  const base = emptyHome({ wallHeight: 2.7 })
  return { ...base, levels: [{ ...base.levels[0], ...level }] }
}
