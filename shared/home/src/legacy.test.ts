import { describe, expect, test } from 'vitest'
import { emptyHome, legacyToHome } from './legacy'
import { describeHome } from './describe'
import type { CanvasV2 } from '../../../contracts/ts/canvas-v2'
import type { SceneV1 } from '../../../contracts/ts/scene-v1'

// A 2D drawing at 40 px/m: a 4 m x 3 m room with a door, a window and a label.
const canvas: CanvasV2 = {
  version: 'canvas-v2',
  scale: { pixelsPerMetre: 40 },
  wallHeight: 2.6,
  walls: [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 160, y: 0 }, thickness: 8 },
    { id: 'w2', start: { x: 160, y: 0 }, end: { x: 160, y: 120 }, thickness: 8, curvature: 20 },
    { id: 'w3', start: { x: 160, y: 120 }, end: { x: 0, y: 120 }, thickness: 8 },
    { id: 'w4', start: { x: 0, y: 120 }, end: { x: 0, y: 0 }, thickness: 8 },
  ],
  openings: [
    { id: 'd1', type: 'door', wallId: 'w1', offset: 0.5, width: 36, height: 2.1 },
    {
      id: 'n1',
      type: 'window',
      wallId: 'w3',
      offset: 0.5,
      width: 48,
      height: 1.2,
      sillHeight: 0.9,
    },
    { id: 'x1', type: 'door', wallId: 'gone', offset: 0.5, width: 36, height: 2.1 },
  ],
  labels: [{ id: 't1', position: { x: 40, y: 40 }, text: 'Kitchen', fontSize: 16 }],
}

// The project's saved 3D scene: absolute plan metres, Y-up.
const scene: SceneV1 = {
  version: 'scene-v1',
  units: 'metre',
  walls: [],
  assets: [
    {
      id: 'a1',
      name: 'Table',
      kind: 'model',
      source: '/furniture/table.glb',
      catalogId: 'cat-1',
      baseSize: { x: 1.2, y: 0.75, z: 0.8 },
      transform: {
        position: { x: 2, y: 0, z: 1.5 },
        rotation: { x: 0, y: 0.5, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
      materialId: 'm1',
    },
    {
      id: 'w1', // clashes with a wall id
      kind: 'primitive',
      source: 'cube',
      transform: {
        position: { x: 1, y: 0.5, z: 1 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.5, y: 0.5, z: 0.5 },
      },
    },
    {
      id: 'a3',
      source: '/uploads/old.glb',
      transform: {
        position: { x: 3, y: 0, z: 2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    },
    {
      id: 'a4',
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    },
  ],
  lighting: {
    ambient: { color: '#fff0e0', intensity: 0.5 },
    lights: [
      {
        id: 'sun',
        type: 'directional',
        color: '#ffffff',
        intensity: 1,
        position: { x: 5, y: 10, z: 5 },
      },
      {
        id: 'lamp',
        type: 'point',
        color: '#ffeeaa',
        intensity: 2,
        position: { x: 2, y: 2.4, z: 1 },
      },
      {
        id: 'spot',
        type: 'spot',
        color: '#ffffff',
        intensity: 1,
        position: { x: 1, y: 2, z: 1 },
        target: { x: 1, y: 0, z: 2 },
      },
      { id: 'nowhere', type: 'point', color: '#ffffff', intensity: 1 },
    ],
  },
  materials: [{ id: 'm1', color: '#884422', textureUrl: '/uploads/wood.jpg' }],
}

describe('legacyToHome', () => {
  const { home, notes } = legacyToHome({ canvas, scene, hasFloorPlan: true })
  const level = home.levels[0]

  test('the drawing becomes metres; openings keep their wall and offset', () => {
    expect(level.wallHeight).toBe(2.6)
    expect(level.walls[0]).toEqual({
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 4, y: 0 },
      thickness: 0.2,
    })
    expect(level.walls[1].curvature).toBe(0.5)
    expect(level.openings).toEqual([
      { id: 'd1', type: 'door', wallId: 'w1', offset: 0.5, width: 0.9, height: 2.1 },
      {
        id: 'n1',
        type: 'window',
        wallId: 'w3',
        offset: 0.5,
        width: 1.2,
        height: 1.2,
        sillHeight: 0.9,
      },
    ])
    expect(level.labels).toEqual([
      { id: 't1', position: { x: 1, y: 1 }, text: 'Kitchen', fontSize: 0.4 },
    ])
    expect(home.trace).toEqual({ pixelsPerMetre: 40, offset: { x: 0, y: 0 } })
  })

  test('3D furniture keeps its place: world (x, z) is plan (x, y), world y is elevation', () => {
    expect(level.items[0]).toEqual({
      id: 'a1',
      name: 'Table',
      kind: 'model',
      source: '/furniture/table.glb',
      catalogId: 'cat-1',
      baseSize: { x: 1.2, y: 0.75, z: 0.8 },
      position: { x: 2, y: 1.5, elevation: 0 },
      rotation: { x: 0, y: 0.5, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      color: '#884422',
      textureUrl: '/uploads/wood.jpg',
    })
    // A primitive is 1 m before scaling; an id clash is renamed.
    expect(level.items[1]).toMatchObject({
      id: 'w1-2',
      kind: 'primitive',
      baseSize: { x: 1, y: 1, z: 1 },
    })
    expect(level.items[1].position).toEqual({ x: 1, y: 1, elevation: 0.5 })
    expect(level.items[2]).toMatchObject({
      id: 'a3',
      kind: 'model',
      baseSize: { x: 1, y: 1, z: 1 },
    })
    expect(level.items).toHaveLength(3)
  })

  test('placed lights carry over; the sun and the ambient light become derived/settings', () => {
    expect(level.lights).toEqual([
      {
        id: 'lamp',
        type: 'point',
        position: { x: 2, y: 1, elevation: 2.4 },
        color: '#ffeeaa',
        intensity: 2,
      },
      {
        id: 'spot',
        type: 'spot',
        position: { x: 1, y: 1, elevation: 2 },
        target: { x: 1, y: 2, elevation: 0 },
        color: '#ffffff',
        intensity: 1,
      },
    ])
    expect(home.environment).toEqual({ ambient: { color: '#fff0e0', intensity: 0.5 } })
  })

  test('everything that could not carry over as is is reported', () => {
    expect(notes).toEqual([
      'Opening x1 was on a missing wall gone; dropped.',
      'Object w1 shared its id; renamed w1-2.',
      'Object a3 had no size; set to 1 m.',
      'Object a4 had no model; dropped.',
    ])
  })

  test('the migrated home describes like the old project (room named by its label)', () => {
    const facts = describeHome(home).levels[0]
    expect(facts.rooms).toHaveLength(1)
    expect(facts.rooms[0]).toMatchObject({ name: 'Kitchen', type: 'kitchen' })
  })

  test('a 3D-only project keeps its grid as the editing area; no plan means no trace', () => {
    const empty: CanvasV2 = { ...canvas, walls: [], openings: [], labels: [] }
    const { home: only3d } = legacyToHome({
      canvas: empty,
      scene,
      grid: { width: 6, length: 8, height: 3.1 },
    })
    expect(only3d.levels[0].area).toEqual({ width: 6, length: 8 })
    expect(only3d.levels[0].wallHeight).toBe(3.1)
    expect(only3d).not.toHaveProperty('trace')
  })

  test('an old-format scene (e.g. glTF JSON) is reported, not carried over; no scene is fine', () => {
    const r = legacyToHome({ canvas, scene: { asset: { version: '2.0' } } })
    expect(r.home.levels[0].items).toEqual([])
    expect(r.notes).toContain(
      'The saved 3D scene is in an old format; its furniture was not carried over.',
    )
    const plain = legacyToHome({ canvas, scene: null })
    expect(plain.home).not.toHaveProperty('environment')
    expect(plain.notes).toEqual(['Opening x1 was on a missing wall gone; dropped.'])
  })
})

test('emptyHome: one empty level', () => {
  expect(emptyHome({ wallHeight: 2.7, area: { width: 5, length: 5 } })).toEqual({
    version: 'home-v1',
    levels: [
      {
        id: 'level-1',
        name: 'Ground floor',
        elevation: 0,
        wallHeight: 2.7,
        area: { width: 5, length: 5 },
        walls: [],
        openings: [],
        labels: [],
        items: [],
        lights: [],
      },
    ],
  })
})
