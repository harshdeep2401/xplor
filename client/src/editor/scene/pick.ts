import * as THREE from 'three'
import type { SceneObject } from '../../types/scene'

type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

// Screen point (client pixels) → normalised device coordinates (-1…1) inside
// the canvas rectangle `rect`.
export function toNdc(clientX: number, clientY: number, rect: Rect) {
  return new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  )
}

// The spot on the floor (y = 0) under a screen point, in editor coordinates,
// or null when the ray misses it (looking at the sky).
export function floorPoint(
  camera: THREE.Camera,
  rect: Rect,
  clientX: number,
  clientY: number,
): { x: number; z: number } | null {
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(toNdc(clientX, clientY, rect), camera)
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = raycaster.ray.intersectPlane(floor, new THREE.Vector3())
  return hit ? { x: hit.x, z: hit.z } : null
}

// The scene object under a screen point, or null. A hit on any child mesh
// resolves to the object that owns it.
export function pickObject(
  camera: THREE.Camera,
  rect: Rect,
  clientX: number,
  clientY: number,
  objects: SceneObject[],
): SceneObject | null {
  const raycaster = new THREE.Raycaster()
  raycaster.setFromCamera(toNdc(clientX, clientY, rect), camera)
  const hits = raycaster.intersectObjects(
    objects.map((o) => o.object3d),
    true,
  )
  if (hits.length === 0) return null

  for (let cur: THREE.Object3D | null = hits[0].object; cur; cur = cur.parent) {
    const node = cur
    const owner = objects.find((o) => o.object3d === node)
    if (owner) return owner
  }
  return null
}
