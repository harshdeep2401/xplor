import fs from 'fs'
import path from 'path'
import type * as THREE from 'three'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { DeferredKTX2Loader, createModelLoader, modelLoader, setModelRenderer } from './modelLoader'

const client = path.join(import.meta.dirname, '..', '..', '..')

// What GLTFLoader keeps of its decoders (not in its public types).
interface LoaderParts {
  dracoLoader: { decoderPath: string }
  ktx2Loader: DeferredKTX2Loader & { transcoderPath: string }
  meshoptDecoder: unknown
}
const parts = (loader: unknown) => loader as LoaderParts

afterEach(() => {
  setModelRenderer(null)
  vi.restoreAllMocks()
})

describe('createModelLoader', () => {
  test('has the Draco, KTX2 and meshopt decoders, from the app base', () => {
    const loader = parts(createModelLoader('/app/'))
    expect(loader.dracoLoader.decoderPath).toBe('/app/draco/')
    expect(loader.ktx2Loader).toBeInstanceOf(DeferredKTX2Loader)
    expect(loader.ktx2Loader.transcoderPath).toBe('/app/basis/')
    expect(loader.meshoptDecoder).toBeTruthy()
  })

  test('one shared loader', () => {
    expect(modelLoader()).toBe(modelLoader())
    expect(parts(modelLoader()).dracoLoader.decoderPath).toBe('/draco/')
  })
})

describe('DeferredKTX2Loader', () => {
  const gpu = {} as THREE.WebGLRenderer

  test('asks for the GPU on its first texture only, not when made', () => {
    const ask = vi.fn(() => gpu)
    const detect = vi
      .spyOn(DeferredKTX2Loader.prototype, 'detectSupport')
      .mockImplementation(function (this: DeferredKTX2Loader) {
        return this
      })
    // The real load would start a transcoder; stop at the parent class.
    const parentLoad = vi
      .spyOn(Object.getPrototypeOf(DeferredKTX2Loader.prototype) as DeferredKTX2Loader, 'load')
      .mockImplementation(() => undefined as never)
    const loader = new DeferredKTX2Loader(ask)
    expect(ask).not.toHaveBeenCalled()

    loader.load('a.ktx2', () => {})
    loader.load('b.ktx2', () => {})
    expect(ask).toHaveBeenCalledTimes(1)
    expect(detect).toHaveBeenCalledTimes(1)
    expect(detect).toHaveBeenCalledWith(gpu)
    expect(parentLoad).toHaveBeenCalledTimes(2)
  })

  test("the shared loader asks the 3D view's renderer when there is one", () => {
    const detect = vi
      .spyOn(DeferredKTX2Loader.prototype, 'detectSupport')
      .mockImplementation(function (this: DeferredKTX2Loader) {
        return this
      })
    vi.spyOn(
      Object.getPrototypeOf(DeferredKTX2Loader.prototype) as DeferredKTX2Loader,
      'load',
    ).mockImplementation(() => undefined as never)
    setModelRenderer(gpu)
    parts(createModelLoader('/')).ktx2Loader.load('a.ktx2', () => {})
    expect(detect).toHaveBeenCalledWith(gpu)
  })
})

test("the Draco decoder in public/draco is three's own (same version)", () => {
  for (const name of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
    const ours = fs.readFileSync(path.join(client, 'public/draco', name))
    const three = fs.readFileSync(
      path.join(client, 'node_modules/three/examples/jsm/libs/draco/gltf', name),
    )
    expect(ours.equals(three), `${name}: copy it again from three`).toBe(true)
  }
})
