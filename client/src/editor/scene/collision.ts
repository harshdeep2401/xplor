import * as THREE from 'three'
import type { SceneObject } from '../../types/scene'
import { isFloor } from './objectMeta'

// Objects closer than this don't count as touching, so a TV standing on its
// stand or a chair pushed against a wall isn't a collision.
export const TOUCH_TOLERANCE = 0.01
// Rugs, mats and other flat things lie under furniture and never collide.
export const FLAT_HEIGHT = 0.05

export function solidBox(obj: THREE.Object3D): THREE.Box3 | null {
  const box = new THREE.Box3().setFromObject(obj)
  if (box.isEmpty() || box.max.y - box.min.y < FLAT_HEIGHT) return null
  return box.expandByScalar(-TOUCH_TOLERANCE)
}

// Ids of the objects `obj` currently overlaps.
export function overlapping(obj: THREE.Object3D, others: SceneObject[]): Set<string> {
  const hits = new Set<string>()
  const box = solidBox(obj)
  if (!box) return hits
  for (const o of others) {
    const other = solidBox(o.object3d)
    if (other && box.intersectsBox(other)) hits.add(o.id)
  }
  return hits
}

// Everything the moving object can bump into: not itself, not floors.
export function collidersFor(id: string, objects: SceneObject[]): SceneObject[] {
  return objects.filter((o) => o.id !== id && !isFloor(o.object3d))
}

// After `obj` was moved (it is at its new position), keep it out of new
// collisions. Only NEW contacts block: an object that already overlaps something
// (dropped into a wall, say) can still be moved out of it. A blocked move puts
// `obj` back at `last`. Returns whether the move was blocked.
export function resolveMove(
  obj: THREE.Object3D,
  last: THREE.Vector3 | undefined,
  blockers: SceneObject[],
): boolean {
  const hits = overlapping(obj, blockers)
  if (hits.size === 0 || !last) return false
  const now = obj.position.clone()
  obj.position.copy(last)
  obj.updateMatrixWorld(true)
  const before = overlapping(obj, blockers)
  const blocked = [...hits].some((id) => !before.has(id))
  if (!blocked) {
    obj.position.copy(now)
    obj.updateMatrixWorld(true)
  }
  return blocked
}
