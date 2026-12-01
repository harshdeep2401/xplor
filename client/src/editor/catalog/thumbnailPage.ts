// The catalog thumbnail renderer (P5.2): runs in catalog-thumbnail.html, a
// page the Vite dev server serves only for the asset pipeline (it is not part
// of the build). Playwright (catalog/thumbnails.spec.ts) hands it a built GLB
// and gets back a WebP picture and what the browser saw in the file.
//
// The model goes through the editor's own loader (Draco, KTX2, meshopt), so
// this is also the check that a compressed catalog model loads in Chrome. The
// light is the 3D view's kind: three's RoomEnvironment, a sun, ACES.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createModelLoader } from '../scene/modelLoader'
import { THUMBNAIL, thumbnailCamera } from './thumbnailView'

export interface ThumbnailResult {
  // data:image/webp;base64,…
  webp: string
  size: { x: number; y: number; z: number }
  // The box's base centre (should be the origin).
  base: { x: number; y: number; z: number }
  meshes: number
  triangles: number
  textures: number
  // Textures the GPU got in a compressed format (KTX2 transcoded).
  compressedTextures: number
}

const side = THUMBNAIL.size * THUMBNAIL.supersample
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
renderer.setPixelRatio(1)
renderer.setSize(side, side)
renderer.setClearColor(0x000000, 0)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.outputColorSpace = THREE.SRGBColorSpace
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.8
const sun = new THREE.DirectionalLight(0xffffff, 1.6)
scene.add(sun, sun.target)

const camera = new THREE.PerspectiveCamera(THUMBNAIL.fov, 1)
const loader = createModelLoader(import.meta.env.BASE_URL, () => renderer)

const MAP_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
] as const

function facts(root: THREE.Object3D) {
  let meshes = 0
  let triangles = 0
  const textures = new Set<THREE.Texture>()
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    meshes++
    const g = mesh.geometry
    triangles += Math.floor((g.index?.count ?? g.getAttribute('position').count) / 3)
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of materials) {
      const props = m as unknown as Record<string, unknown>
      for (const key of MAP_KEYS) {
        const tex = props[key]
        if (tex instanceof THREE.Texture) textures.add(tex)
      }
    }
  })
  const compressed = [...textures].filter((t) => (t as THREE.CompressedTexture).isCompressedTexture)
  return { meshes, triangles, textures: textures.size, compressedTextures: compressed.length }
}

async function render(glbBase64: string): Promise<ThumbnailResult> {
  const bytes = Uint8Array.from(atob(glbBase64), (c) => c.charCodeAt(0))
  const gltf = await loader.parseAsync(bytes.buffer, '')
  const model = gltf.scene
  scene.add(model)

  const box = new THREE.Box3().setFromObject(model)
  const view = thumbnailCamera(box.min, box.max)
  camera.position.set(view.position.x, view.position.y, view.position.z)
  camera.near = view.near
  camera.far = view.far
  camera.updateProjectionMatrix()
  camera.lookAt(view.target.x, view.target.y, view.target.z)
  // The sun from the front left, high: the same on every item.
  const reach = view.far
  sun.position.set(view.target.x - reach * 0.4, view.target.y + reach, view.target.z + reach * 0.7)
  sun.target.position.set(view.target.x, view.target.y, view.target.z)
  renderer.render(scene, camera)

  // Scale the supersampled frame down to the stored size.
  const out = document.createElement('canvas')
  out.width = out.height = THUMBNAIL.size
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('no 2D canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(renderer.domElement, 0, 0, THUMBNAIL.size, THUMBNAIL.size)

  const size = box.getSize(new THREE.Vector3())
  const result: ThumbnailResult = {
    webp: out.toDataURL('image/webp', 0.9),
    size: { x: size.x, y: size.y, z: size.z },
    base: { x: (box.min.x + box.max.x) / 2, y: box.min.y, z: (box.min.z + box.max.z) / 2 },
    ...facts(model),
  }
  scene.remove(model)
  return result
}

declare global {
  interface Window {
    __thumbnail?: (glbBase64: string) => Promise<ThumbnailResult>
  }
}
window.__thumbnail = render
