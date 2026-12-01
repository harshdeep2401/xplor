import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { resolveServerUrl } from '../../services/serverUrl'
import { modelLoader } from './modelLoader'
import { DEFAULT_ASSET_SIZE_M, MAX_PLAUSIBLE_SIZE_M, MIN_PLAUSIBLE_SIZE_M } from '../utils/scale'
import type { Size3 } from '@xplor/home'

// Placed items (models and primitives) share one structure in the 3D view
// (editor/home3d/homeScene):
//
//   wrapper Group  ← the item's transform (position, rotation, scale)
//     └ content    ← fitted so it measures exactly baseSize metres, with its
//                    bottom-centre at the wrapper's origin
//
// so a saved transform means the same thing whatever units the model file was
// authored in, and elevation 0 means "standing on the floor".

// One download per model URL; each placement gets its own copy.
const gltfCache = new Map<string, Promise<GLTF>>()

function loadGltf(url: string): Promise<GLTF> {
  let pending = gltfCache.get(url)
  if (!pending) {
    pending = modelLoader().loadAsync(url)
    // A failed download shouldn't stay cached: let the next attempt retry.
    pending.catch(() => gltfCache.delete(url))
    gltfCache.set(url, pending)
  }
  return pending
}

// Deep copy with its own materials, so recolouring one placed chair doesn't
// recolour every other chair from the same file.
function cloneWithOwnMaterials(root: THREE.Object3D): THREE.Object3D {
  const copy = root.clone(true)
  copy.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => m.clone())
      : mesh.material.clone()
    mesh.castShadow = true
    mesh.receiveShadow = true
  })
  return copy
}

export function measure(obj: THREE.Object3D): Size3 {
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())
  return { x: size.x, y: size.y, z: size.z }
}

// A sensible real-world size for a model with no known size (uploaded or linked
// files): keep it if it's already furniture-sized, otherwise scale it uniformly
// so its largest side is DEFAULT_ASSET_SIZE_M.
export function guessBaseSize(natural: Size3): Size3 {
  const maxDim = Math.max(natural.x, natural.y, natural.z)
  if (!isFinite(maxDim) || maxDim <= 0) return { x: 1, y: 1, z: 1 }
  if (maxDim >= MIN_PLAUSIBLE_SIZE_M && maxDim <= MAX_PLAUSIBLE_SIZE_M) return natural
  const k = DEFAULT_ASSET_SIZE_M / maxDim
  return { x: natural.x * k, y: natural.y * k, z: natural.z * k }
}

// Scale `content` (per axis) to measure exactly `size` metres, then move it so
// its bottom-centre sits at the origin of its parent.
export function fitToSize(content: THREE.Object3D, size: Size3): void {
  content.updateMatrixWorld(true)
  const natural = measure(content)
  const ratio = (target: number, current: number) =>
    current > 1e-9 && target > 0 ? target / current : 1
  content.scale.multiply(
    new THREE.Vector3(ratio(size.x, natural.x), ratio(size.y, natural.y), ratio(size.z, natural.z)),
  )
  content.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(content)
  const centre = box.getCenter(new THREE.Vector3())
  content.position.x -= centre.x
  content.position.z -= centre.z
  content.position.y -= box.min.y
  content.updateMatrixWorld(true)
}

export interface ModelContent {
  content: THREE.Object3D
  animations: THREE.AnimationClip[]
}

// A placed model's own copy of a GLB (relative server paths like /static/...
// are resolved), not yet fitted to a size.
export async function modelContent(source: string): Promise<ModelContent> {
  const gltf = await loadGltf(resolveServerUrl(source))
  return {
    content: cloneWithOwnMaterials(gltf.scene),
    animations: (gltf.animations ?? []).map((a) => a.clone()),
  }
}

// The real-world size to give a model file of unknown size (an upload or a
// catalog entry without dimensions): see guessBaseSize.
export async function modelBaseSize(source: string): Promise<Size3> {
  const { content } = await modelContent(source)
  return guessBaseSize(measure(content))
}

export type PrimitiveShape = 'cube' | 'sphere'

const PRIMITIVE_COLOURS: Record<PrimitiveShape, number> = {
  cube: 0x8aaaff,
  sphere: 0xff8aaf,
}

// A 1 m cube or 1 m-diameter sphere standing on the floor.
export function primitiveContent(shape: PrimitiveShape): THREE.Object3D {
  const geometry =
    shape === 'cube' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.SphereGeometry(0.5, 32, 32)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: PRIMITIVE_COLOURS[shape] }),
  )
  mesh.position.y = 0.5
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}
