// The glTF loader for furniture and uploaded models, with the decoders that
// compressed files need (P5): Draco and meshopt geometry, KTX2 (Basis)
// textures. Decoders are fetched only when a file uses them: the Draco
// decoder from public/draco/ and the Basis transcoder from public/basis/
// (copies of three's own, see the tests). meshopt's decoder is bundled (small).
//
// KTX2 has to know which compressed formats the GPU takes before it can
// transcode. It asks the 3D view's renderer (setModelRenderer); without one
// (the 2D view measuring a model's size) it asks a throwaway renderer once.
import * as THREE from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

let renderer: THREE.WebGLRenderer | null = null

// The 3D view's renderer (null when it goes away).
export function setModelRenderer(next: THREE.WebGLRenderer | null): void {
  renderer = next
}

// A renderer only to read the GPU's texture formats, then let go.
export function probeRenderer(): THREE.WebGLRenderer {
  const probe = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') })
  queueMicrotask(() => {
    probe.dispose()
    probe.forceContextLoss()
  })
  return probe
}

// A KTX2 loader that looks the GPU up on its first texture, not when it is
// made: model files load before the 3D view's renderer exists.
export class DeferredKTX2Loader extends KTX2Loader {
  private detected = false

  constructor(private gpu: () => THREE.WebGLRenderer) {
    super()
  }

  override load(...args: Parameters<KTX2Loader['load']>): ReturnType<KTX2Loader['load']> {
    if (!this.detected) {
      this.detectSupport(this.gpu())
      this.detected = true
    }
    return super.load(...args)
  }
}

export function createModelLoader(
  base: string,
  gpu: () => THREE.WebGLRenderer = () => renderer ?? probeRenderer(),
): GLTFLoader {
  const draco = new DRACOLoader().setDecoderPath(`${base}draco/`)
  const ktx2 = new DeferredKTX2Loader(gpu).setTranscoderPath(`${base}basis/`)
  return new GLTFLoader()
    .setDRACOLoader(draco)
    .setKTX2Loader(ktx2)
    .setMeshoptDecoder(MeshoptDecoder)
}

let shared: GLTFLoader | null = null

// One loader for every model (its decoders keep their workers).
export function modelLoader(): GLTFLoader {
  shared ??= createModelLoader(import.meta.env.BASE_URL)
  return shared
}
