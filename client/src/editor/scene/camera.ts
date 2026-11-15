import * as THREE from 'three'

// Position an orbit-style camera so `box` fits in view: pull back along a fixed
// diagonal by a distance proportional to the box's largest dimension, and aim at
// its centre. Shared by single-object focus and whole-scene frame-on-load.
export function frameCameraOnBox(camera: THREE.Camera, box: THREE.Box3) {
  if (box.isEmpty()) return
  const center = new THREE.Vector3()
  box.getCenter(center)
  const size = new THREE.Vector3()
  box.getSize(size)
  const maxDim = Math.max(size.x, size.y, size.z, 1)
  const distance = maxDim * 1.2 + 2
  const offset = new THREE.Vector3(distance, distance * 0.6, distance)
  camera.position.copy(center.clone().add(offset))
  camera.lookAt(center)
  ;(camera as THREE.PerspectiveCamera).updateProjectionMatrix?.()
}
