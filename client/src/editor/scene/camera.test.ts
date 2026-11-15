import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import { frameCameraOnBox } from './camera'

describe('frameCameraOnBox', () => {
  test('aims at the box centre from a point back along the diagonal', () => {
    const camera = new THREE.PerspectiveCamera()
    const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 2, 4))
    frameCameraOnBox(camera, box)
    // maxDim 10 → distance 14
    expect(camera.position.x).toBeCloseTo(5 + 14)
    expect(camera.position.y).toBeCloseTo(1 + 14 * 0.6)
    expect(camera.position.z).toBeCloseTo(2 + 14)
    const forward = new THREE.Vector3()
    camera.getWorldDirection(forward)
    const toCentre = new THREE.Vector3(5, 1, 2).sub(camera.position).normalize()
    expect(forward.dot(toCentre)).toBeCloseTo(1)
  })

  test('leaves the camera alone for an empty box', () => {
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(1, 2, 3)
    frameCameraOnBox(camera, new THREE.Box3())
    expect(camera.position.toArray()).toEqual([1, 2, 3])
  })

  test('small boxes still get a minimum distance', () => {
    const camera = new THREE.PerspectiveCamera()
    const box = new THREE.Box3(new THREE.Vector3(-0.1, 0, -0.1), new THREE.Vector3(0.1, 0.2, 0.1))
    frameCameraOnBox(camera, box)
    expect(camera.position.distanceTo(new THREE.Vector3(0, 0.1, 0))).toBeGreaterThan(3)
  })
})
