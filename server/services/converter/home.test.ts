// The shared @xplor/home code against the JSON-Schema contracts: what it builds
// must validate as home-v1 (and its derived scene as scene-v1), so the Zod
// schemas in shared/home and contracts/home-v1.schema.json can't drift apart.
import { describe, expect, test } from 'vitest'
import {
  applyHomeCommands,
  emptyHome,
  homeSchema,
  homeToSceneV1,
  itemSchema,
  legacyToHome,
  type HomeCommand,
} from '@xplor/home'
import { normalizeCanvas } from './normalizeCanvas'
import { formatErrors, validateHomeV1, validateSceneV1 } from './validate'

const L = 'level-1'
const commands: HomeCommand[] = [
  {
    type: 'addWalls',
    levelId: L,
    walls: [
      { id: 'a', start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2 },
      { id: 'b', start: { x: 4, y: 0 }, end: { x: 4, y: 3 }, thickness: 0.2, curvature: 0.3 },
      { id: 'c', start: { x: 4, y: 3 }, end: { x: 0, y: 3 }, thickness: 0.2, height: 3 },
      { id: 'd', start: { x: 0, y: 3 }, end: { x: 0, y: 0 }, thickness: 0.2 },
    ],
  },
  {
    type: 'addOpenings',
    levelId: L,
    openings: [
      { id: 'o', type: 'window', wallId: 'a', offset: 0.5, width: 1, height: 1.2, sillHeight: 0.9 },
    ],
  },
  { type: 'addLabels', levelId: L, labels: [{ id: 't', position: { x: 1, y: 1 }, text: 'Den' }] },
  {
    type: 'addItems',
    levelId: L,
    items: [
      {
        id: 'i',
        kind: 'model',
        source: '/furniture/chair.glb',
        catalogId: 'cat',
        baseSize: { x: 0.5, y: 0.9, z: 0.5 },
        position: { x: 2, y: 1.5, elevation: 0 },
        rotation: { x: 0, y: 1, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        color: '#aabbcc',
      },
    ],
  },
  {
    type: 'addLights',
    levelId: L,
    lights: [
      {
        id: 'g',
        type: 'point',
        position: { x: 2, y: 1, elevation: 2.4 },
        color: '#ffffff',
        intensity: 1,
      },
    ],
  },
  { type: 'setTrace', trace: { pixelsPerMetre: 40, offset: { x: 0, y: 0 } } },
  { type: 'setAmbient', color: '#ffffff', intensity: 0.5 },
]

describe('@xplor/home output matches the contracts', () => {
  test('a home built from commands is a valid home-v1, and its scene a valid scene-v1', () => {
    const built = applyHomeCommands(emptyHome({ wallHeight: 2.7 }), commands)
    if (!built.ok) throw new Error(built.reason)
    expect(validateHomeV1(built.doc), formatErrors(validateHomeV1.errors)).toBe(true)
    expect(homeSchema.safeParse(built.doc).success).toBe(true)
    const scene = homeToSceneV1(built.doc)
    expect(validateSceneV1(scene), formatErrors(validateSceneV1.errors)).toBe(true)
  })

  test('a migrated legacy (canvas-v1) project is a valid home-v1', () => {
    const canvas = normalizeCanvas(
      {
        elements: [
          { id: 'w', type: 'wall', startX: 0, startY: 0, endX: 200, endY: 0, thickness: 8 },
          { id: 'd', type: 'door', x: 100, y: 2, width: 36, height: 80, rotation: 0 },
          { id: 'l', type: 'label', x: 50, y: 50, text: 'Hall', fontSize: 16 },
        ],
      },
      { pixelsPerMetre: 40, wallHeight: 2.7 },
    )
    const { home } = legacyToHome({ canvas, scene: null })
    expect(validateHomeV1(home), formatErrors(validateHomeV1.errors)).toBe(true)
    expect(homeSchema.safeParse(home).success).toBe(true)
    expect(home.levels[0].openings).toHaveLength(1)
  })

  test('the contract refuses what the command schemas refuse', () => {
    const bad = { ...emptyHome({ wallHeight: 2.7 }) }
    const item = { id: 'x', kind: 'model', source: 's' } // no size, position...
    bad.levels = [{ ...bad.levels[0], items: [item as never] }]
    expect(itemSchema.safeParse(item).success).toBe(false)
    expect(validateHomeV1(bad)).toBe(false)
    expect(homeSchema.safeParse(bad).success).toBe(false)
    expect(validateHomeV1({ version: 'home-v1', levels: [] })).toBe(false)
  })
})
