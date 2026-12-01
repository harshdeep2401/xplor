// One shared material per surface (editor/scene/surfaces SURFACES), so every
// wall and floor of a kind is the same material and its textures load once.
// Materials exist at once with their base colour; their KTX2 textures load
// once a renderer is attached (KTX2Loader needs it to pick a GPU format) and
// the surface is in use.
// Shared materials are marked userData.shared: rebuilding the walls must not
// dispose them (editor/home3d/homeScene disposeTree).
import * as THREE from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import {
  FIXTURES,
  SURFACES,
  textureUrl,
  type FixtureSpec,
  type SurfaceSpec,
  type TextureMap,
} from './surfaces'

export interface StructureSurfaces {
  // The material for a scene-v1 material id; `fallbackColor` for an id with
  // no surface (a plain colour, also shared).
  material: (id: string, fallbackColor: string) => THREE.Material
}

// Loads one texture; tests pass a fake.
export type TextureLoad = (url: string) => Promise<THREE.Texture>

const MAX_ANISOTROPY = 8

export class SurfaceLibrary implements StructureSurfaces {
  private materials = new Map<string, THREE.MeshStandardMaterial>()
  private pending = 0
  // Set once a renderer is attached: how textures are loaded from then on.
  private loader: { load: TextureLoad; anisotropy: number; onLoaded?: () => void } | null = null
  // Surfaces whose textures have been asked for.
  private started = new Set<string>()
  // One load per file and tile size, shared by the surfaces that use it (each
  // style's wall paint is the same plaster).
  private files = new Map<string, Promise<THREE.Texture>>()
  private textures: THREE.Texture[] = []

  constructor(private base = '/') {}

  material(id: string, fallbackColor: string): THREE.MeshStandardMaterial {
    const key = SURFACES[id] || FIXTURES[id] ? id : `colour:${fallbackColor}`
    let material = this.materials.get(key)
    if (!material) {
      const spec: SurfaceSpec | FixtureSpec | undefined = SURFACES[id] ?? FIXTURES[id]
      const fixture: FixtureSpec | undefined = FIXTURES[id]
      material = new THREE.MeshStandardMaterial({
        color: spec?.color ?? fallbackColor,
        roughness: spec?.roughness ?? 0.9,
        metalness: fixture?.metalness ?? 0,
        emissive: fixture?.emissive ?? '#000000',
        emissiveIntensity: fixture?.emissiveIntensity ?? 1,
      })
      material.name = key
      material.userData.shared = true
      this.materials.set(key, material)
      this.startTextures(key)
    }
    return material
  }

  // Textures still loading.
  loading(): number {
    return this.pending
  }

  // Textures can load with this renderer (once); `onLoaded` after each one
  // arrives (the look changed: draw a frame). Only surfaces in use load: those
  // asked for so far now, the others when first asked for (P5.4: a project
  // downloads its own style's floor and paint, not every style's).
  attach(renderer: THREE.WebGLRenderer, load?: TextureLoad, onLoaded?: () => void): void {
    if (this.loader) return
    let loadTexture = load
    let anisotropy = 1
    if (!loadTexture) {
      const loader = new KTX2Loader()
        .setTranscoderPath(`${this.base}basis/`)
        .detectSupport(renderer)
      loadTexture = (url) => loader.loadAsync(url)
      anisotropy = Math.min(MAX_ANISOTROPY, renderer.capabilities.getMaxAnisotropy())
    }
    this.loader = { load: loadTexture, anisotropy, onLoaded }
    for (const id of this.materials.keys()) this.startTextures(id)
  }

  private startTextures(id: string) {
    const spec = SURFACES[id]
    const material = this.materials.get(id)
    if (!spec || !material || !this.loader || this.started.has(id)) return
    this.started.add(id)
    for (const map of spec.maps) this.loadMap(material, spec, map)
  }

  private file(spec: SurfaceSpec, map: TextureMap): Promise<THREE.Texture> {
    const url = textureUrl(spec.set, map, this.base)
    const key = `${url}@${spec.tileM}`
    let file = this.files.get(key)
    if (!file) {
      const { load, anisotropy } = this.loader!
      file = load(url).then((texture) => {
        texture.wrapS = THREE.RepeatWrapping
        texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(1 / spec.tileM, 1 / spec.tileM)
        texture.anisotropy = anisotropy
        if (map === 'color') texture.colorSpace = THREE.SRGBColorSpace
        this.textures.push(texture)
        return texture
      })
      this.files.set(key, file)
    }
    return file
  }

  private loadMap(material: THREE.MeshStandardMaterial, spec: SurfaceSpec, map: TextureMap) {
    this.pending++
    const onLoaded = this.loader?.onLoaded
    this.file(spec, map).then(
      (texture) => {
        this.pending--
        if (map === 'color') material.map = texture
        if (map === 'normal') {
          material.normalMap = texture
          material.normalScale.set(spec.normalScale, spec.normalScale)
        }
        if (map === 'roughness') material.roughnessMap = texture
        material.needsUpdate = true
        onLoaded?.()
      },
      () => {
        // The surface keeps its plain colour; nothing else depends on it.
        this.pending--
      },
    )
  }

  dispose(): void {
    for (const t of this.textures) t.dispose()
    for (const m of this.materials.values()) m.dispose()
    this.textures = []
    this.materials.clear()
    this.files.clear()
    this.started.clear()
    this.loader = null
  }
}
