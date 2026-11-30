import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import type { Item } from '@xplor/home'
import { primitiveItem } from '../placing/placing'
import { MIN_SCALE, placementOf, transformCommand, writeTransform } from './placement'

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
