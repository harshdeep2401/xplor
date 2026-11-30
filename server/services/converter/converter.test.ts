import { test } from 'vitest'
import assert from 'node:assert/strict'
import { emptyCanvas, normalizeCanvas, validateCanvasV2 } from './index'
import { sceneFromCanvas } from './testing'
import type { CanvasV1, SceneV1 } from './types'

// How a stored canvas (any accepted shape) is read: normalized to canvas-v2,
// then derived into the home document and its scene (@xplor/home). Projects
// that predate the home document are read this way.

// A representative legacy canvas-v1 payload exercising every element type plus
// the tricky cases: a door that snaps to a wall, a window attached by id, and a
// door too far from any wall (dropped).
const legacyCanvas: CanvasV1 = {
  elements: [
    { id: 'w1', type: 'wall', startX: 0, startY: 0, endX: 300, endY: 0, thickness: 8 },
    { id: 'w2', type: 'wall', startX: 300, startY: 0, endX: 300, endY: 200, thickness: 8 },
    { id: 'd1', type: 'door', x: 120, y: 2, width: 40, height: 80, rotation: 0 },
    {
      id: 'win1',
      type: 'window',
      x: 300,
      y: 100,
      startX: 300,
      startY: 80,
      width: 60,
      height: 40,
      rotation: 0,
      curvature: 0,
      attachedWallId: 'w2',
    },
    { id: 'lab1', type: 'label', x: 50, y: 50, text: 'Kitchen', fontSize: 16 },
    { id: 'd2', type: 'door', x: 500, y: 500, width: 40, height: 80, rotation: 0 },
  ],
}

// Golden output. Default scale 100 px/m: 300px -> 3m, 200px -> 2m, 8px -> 0.08m,
// 40px -> 0.4m, 60px -> 0.6m. Door d1 snaps to w1 at offset 120/300 = 0.4;
// window win1 sits on w2 at 100/200 = 0.5; door d2 is dropped (too far).
const expectedScene: SceneV1 = {
  version: 'scene-v1',
  units: 'metre',
  walls: [
    {
      id: 'w1',
      start: { x: 0, z: 0 },
      end: { x: 3, z: 0 },
      thickness: 0.08,
      height: 2.8,
      materialId: 'wall-default',
      openings: [{ id: 'd1', type: 'door', center: 0.4, width: 0.4, height: 2.1, sillHeight: 0 }],
    },
    {
      id: 'w2',
      start: { x: 3, z: 0 },
      end: { x: 3, z: 2 },
      thickness: 0.08,
      height: 2.8,
      materialId: 'wall-default',
      openings: [
        { id: 'win1', type: 'window', center: 0.5, width: 0.6, height: 1.2, sillHeight: 0.9 },
      ],
    },
  ],
  rooms: [],
  assets: [],
  lighting: {
    ambient: { color: '#ffffff', intensity: 0.6 },
    lights: [
      {
        id: 'sun',
        type: 'directional',
        color: '#ffffff',
        intensity: 1,
        position: { x: 5, y: 10, z: 5 },
        target: { x: 0, y: 0, z: 0 },
      },
    ],
  },
  // The surfaces' base colours (P2.3, @xplor/home surfaces.ts).
  materials: [
    { id: 'wall-default', name: 'Wall', color: '#f1ede6', roughness: 0.9, metalness: 0 },
    { id: 'wall-exterior', name: 'Exterior wall', color: '#dcd8d0', roughness: 0.95, metalness: 0 },
    { id: 'floor-wood', name: 'Wood floor', color: '#c49a6c', roughness: 0.6, metalness: 0 },
    { id: 'floor-tile', name: 'Tile floor', color: '#d6d6d3', roughness: 0.3, metalness: 0 },
  ],
}

// The golden scene was made at 100 px/m with 2.8 m walls; pass that scale, so
// this tests the conversion and not whatever the defaults happen to be.
const GOLDEN_SCALE = { pixelsPerMetre: 100, wallHeight: 2.8 }

test('reads a legacy canvas as the expected scene (golden)', () => {
  const scene = sceneFromCanvas(legacyCanvas, GOLDEN_SCALE)
  assert.deepEqual(scene, expectedScene)
})

test('a legacy canvas with no scale gets the defaults (40 px/m, 2.7 m walls)', () => {
  const scene = sceneFromCanvas(legacyCanvas)
  const golden = sceneFromCanvas(legacyCanvas, GOLDEN_SCALE)
  assert.ok(scene.walls.every((w) => w.height === 2.7))
  // Same drawing at 40 px/m instead of 100: every length is 2.5× longer.
  const len = (w: { start: { x: number; z: number }; end: { x: number; z: number } }) =>
    Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z)
  assert.ok(Math.abs(len(scene.walls[0]) - 2.5 * len(golden.walls[0])) < 1e-9)
})

test('is deterministic: same input -> byte-identical output', () => {
  const a = JSON.stringify(sceneFromCanvas(legacyCanvas))
  const b = JSON.stringify(sceneFromCanvas(legacyCanvas))
  assert.equal(a, b)
})

test('drops openings that are too far from any wall', () => {
  const scene = sceneFromCanvas(legacyCanvas)
  const ids = scene.walls.flatMap((w) => (w.openings ?? []).map((o) => o.id))
  assert.ok(!ids.includes('d2'), 'far door d2 should be dropped')
  assert.deepEqual(ids.sort(), ['d1', 'win1'])
})

test('an empty canvas produces a valid, empty-structure scene', () => {
  const scene = sceneFromCanvas({ elements: [] })
  assert.equal(scene.version, 'scene-v1')
  assert.deepEqual(scene.walls, [])
  assert.deepEqual(scene.rooms, [])
})

test('passes through a payload already in canvas-v2', () => {
  const v2 = normalizeCanvas({
    version: 'canvas-v2',
    scale: { pixelsPerMetre: 100 },
    wallHeight: 3,
    walls: [{ id: 'w', start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, thickness: 10 }],
  })
  assert.equal(v2.scale.pixelsPerMetre, 100)
  assert.equal(v2.wallHeight, 3)
})

test('rejects an invalid canvas-v2 payload at the boundary', () => {
  // offset 2 is out of the [0,1] range -> canvas-v2 validation must fail.
  const bad = {
    version: 'canvas-v2',
    scale: { pixelsPerMetre: 50 },
    wallHeight: 2.7,
    walls: [{ id: 'w', start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, thickness: 8 }],
    openings: [{ id: 'o', type: 'door', wallId: 'w', offset: 2, width: 40, height: 2.1 }],
  }
  assert.equal(validateCanvasV2(normalizeCanvas(bad)), false)
})

test('emptyCanvas: a valid canvas-v2 with no walls, at the defaults or the given values', () => {
  const blank = emptyCanvas()
  assert.deepEqual(blank, {
    version: 'canvas-v2',
    scale: { pixelsPerMetre: 40 },
    wallHeight: 2.7,
    walls: [],
  })
  assert.equal(validateCanvasV2(blank), true)
  assert.equal(normalizeCanvas(blank), blank)
  assert.deepEqual(emptyCanvas({ pixelsPerMetre: 50, wallHeight: 2.4 }).scale, {
    pixelsPerMetre: 50,
  })
  assert.equal(emptyCanvas({ wallHeight: 2.4 }).wallHeight, 2.4)
})
