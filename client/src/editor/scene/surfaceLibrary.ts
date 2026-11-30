// One shared material per surface (editor/scene/surfaces SURFACES), so every
// wall and floor of a kind is the same material and its textures load once.
// Materials exist at once with their base colour; their KTX2 textures load
// when a renderer is attached (KTX2Loader needs it to pick a GPU format).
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
  private attached = false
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
    }
    return material
  }

  // Textures still loading.
  loading(): number {
    return this.pending
  }

  // Start loading every surface's textures with this renderer (once);
  // `onLoaded` after each one arrives (the look changed: draw a frame).
  attach(renderer: THREE.WebGLRenderer, load?: TextureLoad, onLoaded?: () => void): void {
    if (this.attached) return
    this.attached = true
    let loadTexture = load
    let anisotropy = 1
    if (!loadTexture) {
      const loader = new KTX2Loader()
        .setTranscoderPath(`${this.base}basis/`)
        .detectSupport(renderer)
      loadTexture = (url) => loader.loadAsync(url)
      anisotropy = Math.min(MAX_ANISOTROPY, renderer.capabilities.getMaxAnisotropy())
    }
    for (const [id, spec] of Object.entries(SURFACES)) {
      const material = this.material(id, spec.color)
      for (const map of spec.maps) {
        this.loadMap(material, spec, map, loadTexture, anisotropy, onLoaded)
      }
    }
  }

  private loadMap(
    material: THREE.MeshStandardMaterial,
    spec: SurfaceSpec,
    map: TextureMap,
    load: TextureLoad,
    anisotropy: number,
    onLoaded?: () => void,
  ) {
    this.pending++
    load(textureUrl(spec.set, map, this.base)).then(
      (texture) => {
        this.pending--
        texture.wrapS = THREE.RepeatWrapping
        texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(1 / spec.tileM, 1 / spec.tileM)
        texture.anisotropy = anisotropy
        if (map === 'color') texture.colorSpace = THREE.SRGBColorSpace
        this.textures.push(texture)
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
    this.attached = false
  }
}
