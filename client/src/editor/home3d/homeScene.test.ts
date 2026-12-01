import { describe, expect, test, vi } from 'vitest'
import * as THREE from 'three'
import { emptyHome, type HomeV1, type Item, type Light } from '@xplor/home'
import { HomeScene, type HomeSceneDeps } from './homeScene'
import { SurfaceLibrary } from '../scene/surfaceLibrary'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const sofa: Item = {
  id: 'sofa',
  name: 'Sofa',
  kind: 'model',
  source: '/static/sofa.glb',
  baseSize: { x: 2, y: 0.8, z: 1 },
  position: { x: 1, y: 2, elevation: 0 },
  rotation: { x: 0, y: 0.5, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
}

const bulb: Light = {
  id: 'bulb',
  type: 'point',
  position: { x: 0, y: 0, elevation: 2 },
  color: '#ff0000',
  intensity: 4,
}

// A 4 × 3 m room with its name.
function home(change: Partial<HomeV1['levels'][0]> = {}): HomeV1 {
  const base = emptyHome({ wallHeight: 2.5 })
  const w = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
    id,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness: 0.1,
  })
  return {
    ...base,
    levels: [
      {
        ...base.levels[0],
        walls: [w('n', 0, 0, 4, 0), w('e', 4, 0, 4, 3), w('s', 4, 3, 0, 3), w('w', 0, 3, 0, 0)],
        labels: [{ id: 'l', position: { x: 2, y: 1.5 }, text: 'Study' }],
        ...change,
      },
    ],
  }
}

const box = () =>
  new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshStandardMaterial({ color: 0x777777 }),
  )

function setup(overrides: Partial<HomeSceneDeps> = {}) {
  const deps: HomeSceneDeps = {
    loadContent: vi.fn(async () => ({ content: box() })),
    loadTexture: vi.fn(async () => new THREE.Texture()),
    onLoadError: vi.fn(),
    ...overrides,
  }
  return { scene: new HomeScene(deps), deps }
}

const meshOf = (obj: THREE.Object3D | null) => {
  let found: THREE.Mesh | null = null
  obj?.traverse((c) => {
    if (!found && (c as THREE.Mesh).isMesh) found = c as THREE.Mesh
  })
  return found as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
}

describe('HomeScene: walls and floors', () => {
  test('built from the plan, pickable, named, and rebuilt only when the plan changes', () => {
    const { scene } = setup()
    scene.update(home())
    const ids = scene.pickables().map((p) => p.id)
    expect(ids).toEqual(expect.arrayContaining(['n', 'e', 's', 'w', 'room-1']))
    expect(scene.kindOf('n')).toBe('structure')
    expect(scene.structureName('room-1')).toBe('Floor: Study')
    expect(scene.structureName('nope')).toBeNull()
    expect(scene.kindOf('nope')).toBeNull()

    const wall = scene.pickables().find((p) => p.id === 'n')!.object3d
    scene.update(home({ items: [sofa] }))
    expect(scene.pickables().find((p) => p.id === 'n')!.object3d).toBe(wall)

    scene.update(home({ wallHeight: 3 }))
    const rebuilt = scene.pickables().find((p) => p.id === 'n')!.object3d
    expect(rebuilt).not.toBe(wall)
    expect(wall.parent).toBeNull()
  })

  test("the home's style rebuilds them with its wall paint and floor (P5.4)", () => {
    const surfaces = new SurfaceLibrary()
    const { scene } = setup({ surfaces })
    const structure = (id: string) => scene.pickables().find((p) => p.id === id)!.object3d
    // A wall with an outside face has two materials: inside first.
    const materialOf = (id: string) => {
      const m = meshOf(structure(id)).material as THREE.Material | THREE.Material[]
      return (Array.isArray(m) ? m[0] : m).name
    }
    scene.update(home())
    expect(materialOf('n')).toBe('wall-default')
    expect(materialOf('room-1')).toBe('floor-wood')
    const wall = structure('n')

    scene.update({ ...home(), style: 'classic' })
    expect(structure('n')).not.toBe(wall)
    expect(materialOf('n')).toBe('wall-classic')
    expect(materialOf('room-1')).toBe('floor-wood-classic')

    // Back to no style (undo): today's materials again.
    scene.update(home())
    expect(materialOf('room-1')).toBe('floor-wood')
  })
})

describe('HomeScene: items', () => {
  test('one wrapper per item, placed at once; its model fitted to its size when loaded', async () => {
    const { scene, deps } = setup()
    scene.update(home({ items: [sofa] }))
    const obj = scene.objectOf('sofa')!
    expect(scene.kindOf('sofa')).toBe('item')
    expect(obj.name).toBe('Sofa')
    expect(obj.position.toArray()).toEqual([1, 0, 2])
    expect(obj.rotation.y).toBe(0.5)
    expect(obj.children).toHaveLength(0)

    await flush()
    expect(obj.children).toHaveLength(1)
    const size = new THREE.Box3().setFromObject(obj.children[0]).getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(2)
    expect(size.y).toBeCloseTo(0.8)
    expect(size.z).toBeCloseTo(1)

    // Moving it rewrites the transform; nothing reloads.
    scene.update(home({ items: [{ ...sofa, position: { x: 3, y: 1, elevation: 0.5 } }] }))
    expect(scene.objectOf('sofa')).toBe(obj)
    expect(obj.position.toArray()).toEqual([3, 0.5, 1])
    expect(deps.loadContent).toHaveBeenCalledTimes(1)
    expect(scene.objects()).toEqual([{ id: 'sofa', name: 'Sofa', object3d: obj }])
  })

  test('a new source reloads; a load overtaken by another is dropped', async () => {
    const slow: ((v: { content: THREE.Object3D }) => void)[] = []
    const { scene } = setup({
      loadContent: vi.fn(() => new Promise<{ content: THREE.Object3D }>((r) => slow.push(r))),
    })
    scene.update(home({ items: [sofa] }))
    scene.update(home({ items: [{ ...sofa, source: '/static/other.glb' }] }))
    const first = box()
    slow[0]({ content: first })
    const second = box()
    slow[1]({ content: second })
    await flush()
    const obj = scene.objectOf('sofa')!
    expect(obj.children).toEqual([second])
    expect(first.parent).toBeNull()
  })

  test('removed items go; a load finishing after the removal is dropped', async () => {
    let finish: (v: { content: THREE.Object3D }) => void = () => {}
    const { scene } = setup({
      loadContent: vi.fn(() => new Promise<{ content: THREE.Object3D }>((r) => (finish = r))),
    })
    scene.update(home({ items: [sofa] }))
    const obj = scene.objectOf('sofa')!
    scene.update(home())
    expect(scene.objectOf('sofa')).toBeNull()
    expect(obj.parent).toBeNull()
    finish({ content: box() })
    await flush()
    expect(obj.children).toHaveLength(0)
  })

  test("a model that can't be loaded shows as a box of its size, and says so", async () => {
    const { scene, deps } = setup({
      loadContent: vi.fn(async () => Promise.reject(new Error('404'))),
    })
    scene.update(home({ items: [{ ...sofa, name: undefined }] }))
    await flush()
    expect(deps.onLoadError).toHaveBeenCalledWith('Object')
    const { parameters } = meshOf(scene.objectOf('sofa')).geometry as THREE.BoxGeometry
    expect(parameters).toMatchObject({ width: 2, height: 0.8, depth: 1 })
  })

  test('colour and texture are applied; taking the colour off reloads the model', async () => {
    const { scene, deps } = setup()
    scene.update(home({ items: [{ ...sofa, color: '#00ff00', textureUrl: '/t.png' }] }))
    await flush()
    const obj = scene.objectOf('sofa')!
    expect(meshOf(obj).material.color.getHexString()).toBe('00ff00')
    expect(deps.loadTexture).toHaveBeenCalledWith('/t.png')
    await flush()
    expect(meshOf(obj).material.map).toBeInstanceOf(THREE.Texture)

    scene.update(home({ items: [{ ...sofa, color: '#00ff00' }] }))
    expect(meshOf(obj).material.map).toBeNull()

    scene.update(home({ items: [sofa] }))
    expect(deps.loadContent).toHaveBeenCalledTimes(2)
    await flush()
    expect(meshOf(obj).material.color.getHexString()).toBe('777777')
  })

  test('a texture that arrives after it was changed again is dropped; a failed one is reported', async () => {
    let deliver: (t: THREE.Texture) => void = () => {}
    const { scene, deps } = setup({
      loadTexture: vi.fn((url: string) =>
        url === '/bad.png'
          ? Promise.reject(new Error('404'))
          : new Promise<THREE.Texture>((r) => (deliver = r)),
      ),
    })
    scene.update(home({ items: [sofa] }))
    await flush()
    scene.update(home({ items: [{ ...sofa, textureUrl: '/a.png' }] }))
    scene.update(home({ items: [{ ...sofa, textureUrl: '/bad.png' }] }))
    const late = new THREE.Texture()
    const dispose = vi.spyOn(late, 'dispose')
    deliver(late)
    await flush()
    expect(dispose).toHaveBeenCalled()
    expect(meshOf(scene.objectOf('sofa')).material.map).toBeFalsy()
    expect(deps.onLoadError).toHaveBeenCalledWith('the texture of Sofa')
  })

  test('a lamp carries a light', async () => {
    const { scene } = setup()
    scene.update(home({ items: [{ ...sofa, name: 'Floor lamp' }] }))
    await flush()
    const lamp = scene.objectOf('sofa')!.getObjectByName('lamp-light')
    expect(lamp).toBeInstanceOf(THREE.PointLight)
    expect(lamp!.position.y).toBeCloseTo(0.95)
  })

  test('sync puts a moved object back where the document has it', () => {
    const { scene } = setup()
    scene.update(home({ items: [sofa], lights: [bulb] }))
    const obj = scene.objectOf('sofa')!
    obj.position.set(9, 9, 9)
    scene.sync('sofa')
    expect(obj.position.toArray()).toEqual([1, 0, 2])
    scene.objectOf('bulb')!.position.set(5, 5, 5)
    scene.sync('bulb')
    expect(scene.objectOf('bulb')!.position.toArray()).toEqual([0, 2, 0])
    scene.sync('nothing')
  })
})

describe('HomeScene: lights', () => {
  test('a point light with a bulb, updated in place', () => {
    const { scene } = setup()
    scene.update(home({ lights: [bulb] }))
    const obj = scene.objectOf('bulb')!
    expect(scene.kindOf('bulb')).toBe('light')
    const light = obj.children.find((c) => c instanceof THREE.PointLight) as THREE.PointLight
    expect(light.intensity).toBe(4)
    expect(light.color.getHexString()).toBe('ff0000')
    scene.update(home({ lights: [{ ...bulb, intensity: 1, color: '#0000ff' }] }))
    expect(scene.objectOf('bulb')).toBe(obj)
    expect(light.intensity).toBe(1)
    expect(light.color.getHexString()).toBe('0000ff')
  })

  test('a spotlight points at its target (or straight down); a type change rebuilds it', () => {
    const { scene } = setup()
    scene.update(home({ lights: [{ ...bulb, type: 'spot' }] }))
    const obj = scene.objectOf('bulb')!
    expect(obj.name).toBe('Spotlight')
    const spot = obj.children.find((c) => c instanceof THREE.SpotLight) as THREE.SpotLight
    expect(spot.target.position.toArray()).toEqual([0, -1, 0])
    scene.update(
      home({ lights: [{ ...bulb, type: 'spot', target: { x: 1, y: 2, elevation: 0 } }] }),
    )
    expect(spot.target.position.toArray()).toEqual([1, -2, 2])
    scene.update(home({ lights: [bulb] }))
    expect(scene.objectOf('bulb')).not.toBe(obj)
    expect(scene.objectOf('bulb')!.name).toBe('Light')
  })

  test('an id that changes kind gets a new object', () => {
    const { scene } = setup()
    scene.update(home({ items: [{ ...sofa, id: 'x' }] }))
    const item = scene.objectOf('x')
    scene.update(home({ lights: [{ ...bulb, id: 'x' }] }))
    expect(scene.kindOf('x')).toBe('light')
    scene.update(home({ items: [{ ...sofa, id: 'x' }] }))
    expect(scene.kindOf('x')).toBe('item')
    expect(scene.objectOf('x')).not.toBe(item)
  })
})

test('dispose empties the scene; an update afterwards builds it again', () => {
  const { scene } = setup()
  scene.update(home({ items: [sofa], lights: [bulb] }))
  scene.dispose()
  expect(scene.root.children).toHaveLength(0)
  expect(scene.pickables()).toEqual([])
  scene.sync('sofa')
  scene.update(home({ items: [sofa] }))
  expect(scene.objectOf('sofa')).not.toBeNull()
  expect(scene.pickables().length).toBeGreaterThan(1)
})

test('counts the models and textures still loading, failed ones included', async () => {
  let finish: (c: { content: THREE.Object3D }) => void = () => {}
  const { scene } = setup({
    loadContent: vi.fn(
      () =>
        new Promise<{ content: THREE.Object3D }>((resolve) => {
          finish = resolve
        }),
    ),
    loadTexture: vi.fn(async () => {
      throw new Error('404')
    }),
  })
  expect(scene.loading()).toBe(0)
  scene.update(home({ items: [{ ...sofa, textureUrl: '/t.png' }] }))
  expect(scene.loading()).toBe(1)
  finish({ content: box() })
  await flush()
  // The model is in; its texture load started and failed.
  await flush()
  expect(scene.loading()).toBe(0)
})

test('placed lights cast shadows unless switched off (Low quality), new ones too', () => {
  const { scene } = setup()
  scene.update(home({ lights: [bulb] }))
  const lightOf = (id: string) =>
    scene.objectOf(id)!.children.find((c) => (c as THREE.Light).isLight) as THREE.PointLight
  expect(lightOf('bulb').castShadow).toBe(true)
  scene.setLightShadows(false)
  expect(lightOf('bulb').castShadow).toBe(false)
  scene.update(home({ lights: [bulb, { ...bulb, id: 'bulb2' }] }))
  expect(lightOf('bulb2').castShadow).toBe(false)
  scene.setLightShadows(true)
  expect(lightOf('bulb').castShadow).toBe(true)
})

test('ceilings cast the sun shadow only when asked (walk mode), also after a rebuild', () => {
  const { scene } = setup()
  scene.update(home())
  const ceilings = () => scene.pickables().find((s) => s.id === 'ceilings')!.object3d
  expect(ceilings().castShadow).toBe(false)
  const v1 = scene.version()
  scene.setCeilingShadows(true)
  expect(ceilings().castShadow).toBe(true)
  // The shadow maps are redrawn; asking again changes nothing.
  const v2 = scene.version()
  expect(v2).toBeGreaterThan(v1)
  scene.setCeilingShadows(true)
  expect(scene.version()).toBe(v2)
  // Walls and ceilings rebuilt (an undo while walking): still casting.
  scene.update(home({ wallHeight: 3 }))
  expect(ceilings().castShadow).toBe(true)
  scene.setCeilingShadows(false)
  expect(ceilings().castShadow).toBe(false)
  // No walls, no ceilings: nothing to switch.
  scene.update(home({ walls: [] }))
  expect(() => scene.setCeilingShadows(true)).not.toThrow()
})

test('dollhouse: ceilings and the walls facing the camera hidden with their doors and windows', () => {
  const { scene } = setup()
  const door = { id: 'd', type: 'door' as const, wallId: 's', offset: 0.5, width: 0.9, height: 2.1 }
  scene.update(home({ openings: [door] }))
  const shown = () =>
    scene
      .pickables()
      .filter((s) => s.object3d.visible)
      .map((s) => s.id)
  const everything = shown()
  expect(everything).toEqual(expect.arrayContaining(['s', 'doors-windows:s', 'ceilings']))
  expect(scene.hiddenWalls()).toEqual([])

  // The camera on the +z side (sector 2: plan y grows to the south wall 's').
  const v1 = scene.version()
  scene.setDollhouse(true, 2)
  expect(scene.hiddenWalls()).toEqual(['s'])
  expect(shown()).not.toContain('s')
  expect(shown()).not.toContain('doors-windows:s')
  expect(shown()).not.toContain('ceilings')
  expect(shown()).toContain('n')
  const v2 = scene.version()
  expect(v2).toBeGreaterThan(v1)
  // Same sector, same set: nothing to redraw.
  scene.setDollhouse(true, 2)
  expect(scene.version()).toBe(v2)
  // Over the south-east corner: two walls.
  scene.setDollhouse(true, 1)
  expect(scene.hiddenWalls().sort()).toEqual(['e', 's'])
  // Looking straight down: ceilings still hidden, every wall back.
  scene.setDollhouse(true, null)
  expect(scene.hiddenWalls()).toEqual([])
  expect(shown()).not.toContain('ceilings')

  // A rebuild (an undo) keeps the cutaway for the same camera.
  scene.setDollhouse(true, 2)
  scene.update(home({ openings: [door], wallHeight: 3 }))
  expect(scene.hiddenWalls()).toEqual(['s'])
  expect(shown()).not.toContain('s')

  // Leaving shows everything again; a rebuild after that too.
  scene.setDollhouse(false)
  expect(shown().sort()).toEqual([...everything].sort())
  scene.update(home({ openings: [door], wallHeight: 2.8 }))
  expect(scene.hiddenWalls()).toEqual([])
  expect(shown().sort()).toEqual([...everything].sort())
})

test('surfaces: shared materials survive a wall rebuild; their loads count; the renderer is passed on', () => {
  const surfaces = new SurfaceLibrary()
  const attach = vi.spyOn(surfaces, 'attach').mockImplementation(() => {})
  vi.spyOn(surfaces, 'loading').mockReturnValue(2)
  const { scene } = setup({ surfaces })
  scene.update(home())
  const paint = surfaces.material('wall-default', '')
  const dispose = vi.spyOn(paint, 'dispose')
  // Move a wall: walls and floors are rebuilt, the shared paint stays.
  scene.update(home({ wallHeight: 3 }))
  expect(dispose).not.toHaveBeenCalled()
  expect(scene.loading()).toBe(2)
  const renderer = {} as THREE.WebGLRenderer
  scene.attachRenderer(renderer)
  expect(attach).toHaveBeenCalledWith(renderer, undefined, expect.any(Function))
  // Closing the view frees them.
  scene.dispose()
  expect(dispose).toHaveBeenCalled()
})

test('version() moves whenever the picture may change (so shadows are redrawn)', async () => {
  const surfaces = new SurfaceLibrary()
  const { scene } = setup({ surfaces })
  const v0 = scene.version()
  scene.update(home({ items: [{ ...sofa, textureUrl: '/t.png' }] }))
  const v1 = scene.version()
  expect(v1).toBeGreaterThan(v0)
  // The model and then its texture arrive.
  await flush()
  await flush()
  const v2 = scene.version()
  expect(v2).toBeGreaterThan(v1)
  scene.setLightShadows(false)
  expect(scene.version()).toBeGreaterThan(v2)
  // A surface texture arriving counts too, and every change is announced.
  const announced = vi.fn()
  const stop = scene.onChange(announced)
  const attach = surfaces.attach.bind(surfaces)
  vi.spyOn(surfaces, 'attach').mockImplementation((renderer, _load, onLoaded) =>
    attach(renderer, async () => new THREE.Texture(), onLoaded),
  )
  const v3 = scene.version()
  scene.attachRenderer({} as THREE.WebGLRenderer)
  await flush()
  expect(scene.version()).toBeGreaterThan(v3)
  expect(announced).toHaveBeenCalled()
  stop()
  announced.mockClear()
  scene.setLightShadows(true)
  expect(announced).not.toHaveBeenCalled()
  // Nothing happening: no change.
  const v4 = scene.version()
  expect(scene.version()).toBe(v4)
})
