import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import type { SceneObject } from '../../types/scene'
import { floorPoint, pickObject, toNdc } from './pick'

const rect = { left: 100, top: 50, width: 400, height: 200 }

// Camera 10 m above the origin looking straight down (-Z is "up" on screen).
function topCamera() {
  const camera = new THREE.PerspectiveCamera(50, rect.width / rect.height, 0.1, 100)
  camera.position.set(0, 10, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  return camera
}

describe('toNdc', () => {
  test('maps the canvas corners and centre', () => {
    expect(toNdc(300, 150, rect).toArray().map(Math.abs)).toEqual([0, 0])
    expect(toNdc(100, 50, rect).toArray()).toEqual([-1, 1])
    expect(toNdc(500, 250, rect).toArray()).toEqual([1, -1])
  })
})

describe('floorPoint', () => {
  test('the centre of the canvas looks at the origin', () => {
    const p = floorPoint(topCamera(), rect, 300, 150)!
    expect(p.x).toBeCloseTo(0)
    expect(p.z).toBeCloseTo(0)
  })

  test('is null when the ray points away from the floor', () => {
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(0, 1, 0)
    camera.lookAt(0, 5, -1)
    camera.updateMatrixWorld(true)
    expect(floorPoint(camera, rect, 300, 150)).toBeNull()
  })
})

describe('pickObject', () => {
  function cubeAt(id: string, x: number): SceneObject {
    const group = new THREE.Group()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    group.add(mesh)
    group.position.set(x, 0, 0)
    group.updateMatrixWorld(true)
    return { id, name: id, object3d: group }
  }

  test('a hit on a child mesh resolves to the owning object', () => {
    const a = cubeAt('a', 0)
    const b = cubeAt('b', 5)
    expect(pickObject(topCamera(), rect, 300, 150, [a, b])?.id).toBe('a')
  })

  test('empty space picks nothing', () => {
    const b = cubeAt('b', 5)
    expect(pickObject(topCamera(), rect, 300, 150, [b])).toBeNull()
  })
})
