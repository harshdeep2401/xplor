import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { applyHomeCommand, editingArea, emptyHome, type HomeV1, type Item } from '@xplor/home'
import {
  clampToArea,
  defaultSpot,
  freeSpotNear,
  MIN_SCALE,
  modelItem,
  newLight,
  placementOf,
  primitiveItem,
  transformCommand,
  writeTransform,
} from './placement'

const room = (width = 6, length = 4): HomeV1 =>
  emptyHome({ wallHeight: 2.7, area: { width, length } })
const levelId = (home: HomeV1) => home.levels[0].id

describe('where new things go', () => {
  const area = editingArea(room().levels[0])

  test('default spots step across a 4-wide grid around the middle, inside the edges', () => {
    expect(defaultSpot(0, area)).toEqual({ x: -1.2, y: -1.2 })
    expect(defaultSpot(1, area).x).toBeCloseTo(-0.4)
    expect(defaultSpot(4, area)).toEqual({ x: -1.2, y: expect.closeTo(-0.4) })
    // Far along: held 0.5 m in from the edge.
    expect(defaultSpot(3 + 4 * 20, area)).toEqual({ x: expect.closeTo(1.2), y: 1.5 })
  })

  test('points are kept inside the area', () => {
    expect(clampToArea({ x: 10, y: -10 }, area)).toEqual({ x: 3, y: -2 })
    expect(clampToArea({ x: 1, y: 1 }, area)).toEqual({ x: 1, y: 1 })
  })

  test('the free spot nearest a point: the point itself when free, else around it', () => {
    let home = room()
    const add = (spot: { x: number; y: number }) => ({
      type: 'addItems' as const,
      levelId: levelId(home),
      items: [{ ...primitiveItem('cube', spot), id: `c${spot.x},${spot.y}` }],
    })
    const first = freeSpotNear(home, { x: 0, y: 0 }, add)
    expect(first?.type === 'addItems' && first.items[0].position).toEqual({
      x: 0,
      y: 0,
      elevation: 0,
    })
    const r = applyHomeCommand(home, first!)
    if (!r.ok) throw new Error(r.reason)
    home = r.doc
    // The middle is taken: the next cube goes next to it, not into it.
    const second = freeSpotNear(home, { x: 0, y: 0 }, add)
    expect(second).not.toBeNull()
    expect(applyHomeCommand(home, second!).ok).toBe(true)
  })

  test('no free spot near: null', () => {
    // A slab covering everything within reach.
    const slab = {
      ...primitiveItem('cube', { x: 0, y: 0 }),
      id: 'slab',
      baseSize: { x: 20, y: 1, z: 20 },
    }
    const home = room(30, 30)
    home.levels[0].items = [slab]
    const cube = (spot: { x: number; y: number }) => ({
      type: 'addItems' as const,
      levelId: levelId(home),
      items: [{ ...primitiveItem('cube', spot), id: 'c' }],
    })
    expect(freeSpotNear(home, { x: 0, y: 0 }, cube)).toBeNull()
  })

  test('new items and lights', () => {
    const model = modelItem(
      { source: '/s.glb', name: 'Sofa', catalogId: 'k-sofa', baseSize: { x: 2, y: 1, z: 1 } },
      { x: 1, y: 2, elevation: 0 },
      Math.PI,
    )
    expect(model).toMatchObject({
      kind: 'model',
      name: 'Sofa',
      catalogId: 'k-sofa',
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    })
    expect(
      modelItem({ source: '/s.glb', name: 'A', baseSize: model.baseSize }, model.position),
    ).not.toHaveProperty('catalogId')
    expect(primitiveItem('sphere', { x: 0, y: 0 })).toMatchObject({
      name: 'Sphere',
      source: 'sphere',
    })
    expect(primitiveItem('cube', { x: 0, y: 0 }).name).toBe('Cube')
    expect(newLight({ x: 1, y: 1 })).toMatchObject({ type: 'point', position: { elevation: 1.2 } })
  })
})

describe('transforms between the document and three.js', () => {
  const item: Item = {
    ...primitiveItem('cube', { x: 1, y: 2 }),
    position: { x: 1, y: 2, elevation: 0.5 },
    rotation: { x: 0, y: 1, z: 0 },
    scale: { x: 2, y: 1, z: 1 },
  }

  test('plan (x, y) is world (x, z); world y adds the level elevation', () => {
    const obj = new THREE.Group()
    writeTransform(obj, item, 3)
    expect(obj.position.toArray()).toEqual([1, 3.5, 2])
    expect(obj.rotation.y).toBe(1)
    expect(obj.scale.toArray()).toEqual([2, 1, 1])
    expect(placementOf(obj, 3)).toEqual(item.position)
    // A light has no rotation or scale.
    writeTransform(obj, { position: { x: 0, y: 0, elevation: 1 } }, 0)
    expect(obj.scale.toArray()).toEqual([2, 1, 1])
  })

  test('the command for an object the handles moved', () => {
    const obj = new THREE.Group()
    writeTransform(obj, item, 0)
    obj.scale.set(-1, 0, 3)
    expect(transformCommand('l1', 0, 'item', item.id, obj)).toEqual({
      type: 'transformItem',
      levelId: 'l1',
      id: item.id,
      position: item.position,
      rotation: { x: 0, y: 1, z: 0 },
      // Never flipped or flat.
      scale: { x: 1, y: MIN_SCALE, z: 3 },
    })
    expect(transformCommand('l1', 0, 'light', 'g1', obj)).toEqual({
      type: 'updateLight',
      levelId: 'l1',
      id: 'g1',
      patch: { position: item.position },
    })
  })
})
