import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import type { SceneObject } from '../../types/scene'
import { collidersFor, overlapping, resolveMove, solidBox } from './collision'
import { setMeta } from './objectMeta'

// A box object whose base sits on the floor at (x, z).
function box(id: string, x: number, z: number, w = 1, h = 1, d = 1): SceneObject {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d))
  mesh.position.y = h / 2
  const group = new THREE.Group()
  group.add(mesh)
  group.position.set(x, 0, z)
  group.updateMatrixWorld(true)
  return { id, name: id, object3d: group }
}

describe('solidBox', () => {
  test('flat things (rugs) have no solid box', () => {
    expect(solidBox(box('rug', 0, 0, 2, 0.02, 2).object3d)).toBeNull()
  })

  test('is shrunk by the touch tolerance', () => {
    const b = solidBox(box('a', 0, 0).object3d)!
    expect(b.max.x).toBeCloseTo(0.49)
    expect(b.min.x).toBeCloseTo(-0.49)
  })
})

describe('overlapping', () => {
  test('finds the objects that intersect, not the ones that merely touch', () => {
    const me = box('me', 0, 0)
    const hit = box('hit', 0.5, 0)
    const touching = box('touching', 1, 0)
    const far = box('far', 5, 0)
    expect(overlapping(me.object3d, [hit, touching, far])).toEqual(new Set(['hit']))
  })

  test('a rug overlaps nothing', () => {
    const rug = box('rug', 0, 0, 2, 0.02, 2)
    expect(overlapping(rug.object3d, [box('a', 0, 0)]).size).toBe(0)
  })
})

describe('collidersFor', () => {
  test('excludes the object itself and floors', () => {
    const me = box('me', 0, 0)
    const other = box('other', 3, 0)
    const floor = box('floor', 0, 0, 10, 0.1, 10)
    setMeta(floor.object3d, { kind: 'floor', refId: 'r1' })
    expect(collidersFor('me', [me, other, floor]).map((o) => o.id)).toEqual(['other'])
  })
})

describe('resolveMove', () => {
  test('a move into another object is reverted', () => {
    const me = box('me', 0, 0)
    const wall = box('wall', 1.2, 0)
    const last = new THREE.Vector3(0, 0, 0)
    me.object3d.position.set(0.5, 0, 0) // now overlaps the wall
    me.object3d.updateMatrixWorld(true)
    expect(resolveMove(me.object3d, last, [wall])).toBe(true)
    expect(me.object3d.position.toArray()).toEqual([0, 0, 0])
  })

  test('a free move is kept', () => {
    const me = box('me', 0, 0)
    me.object3d.position.set(2, 0, 0)
    me.object3d.updateMatrixWorld(true)
    expect(resolveMove(me.object3d, new THREE.Vector3(0, 0, 0), [box('wall', 5, 0)])).toBe(false)
    expect(me.object3d.position.x).toBe(2)
  })

  test('an object already inside another can still be moved (or stay inside the same one)', () => {
    const me = box('me', 0, 0)
    const wall = box('wall', 0.5, 0) // overlaps at the start too
    const last = new THREE.Vector3(0, 0, 0)
    me.object3d.position.set(-0.2, 0, 0)
    me.object3d.updateMatrixWorld(true)
    expect(resolveMove(me.object3d, last, [wall])).toBe(false)
    expect(me.object3d.position.x).toBeCloseTo(-0.2)
  })

  test('without a known good position nothing is reverted', () => {
    const me = box('me', 0, 0)
    expect(resolveMove(me.object3d, undefined, [box('wall', 0.5, 0)])).toBe(false)
  })
})
