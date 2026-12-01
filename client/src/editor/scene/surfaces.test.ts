import fs from 'fs'
import path from 'path'
import { describe, expect, test, vi } from 'vitest'
import * as THREE from 'three'
import { ALL_SURFACE_MATERIAL_IDS } from '@xplor/home'
import { SURFACES, mergeWallParts, metreUvs, outsideFaceParts, textureUrl } from './surfaces'
import { SurfaceLibrary } from './surfaceLibrary'
import { buildSceneObjectsFromSceneV1, fixturesId } from './buildFromSceneV1'

const client = path.resolve(import.meta.dirname, '../../..')

describe('surface specs and their files', () => {
  test('every surface material of @xplor/home (every style) has a surface', () => {
    expect(Object.keys(SURFACES).sort()).toEqual([...ALL_SURFACE_MATERIAL_IDS].sort())
  })

  test('every texture a surface uses is in public/textures', () => {
    for (const spec of Object.values(SURFACES)) {
      for (const map of spec.maps) {
        const file = path.join(client, 'public', textureUrl(spec.set, map))
        expect(fs.existsSync(file), file).toBe(true)
      }
    }
    expect(textureUrl('oak-floor', 'color', '/app/')).toBe('/app/textures/oak-floor/color.ktx2')
  })

  test("the Basis transcoder in public/basis is three's own (same version)", () => {
    for (const name of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
      const ours = fs.readFileSync(path.join(client, 'public/basis', name))
      const three = fs.readFileSync(
        path.join(client, 'node_modules/three/examples/jsm/libs/basis', name),
      )
      expect(ours.equals(three), `${name}: copy it again from three`).toBe(true)
    }
  })
})

describe('metreUvs', () => {
  test('UVs are metres in the frame of the wall, so pieces line up', () => {
    const box = new THREE.BoxGeometry(2, 3, 0.2)
    metreUvs(box, { x: 5, y: 1.5, z: 0 })
    const uv = box.getAttribute('uv')
    const normal = box.getAttribute('normal')
    const front: number[][] = []
    for (let i = 0; i < uv.count; i++) {
      if (normal.getZ(i) > 0.5) front.push([uv.getX(i), uv.getY(i)])
    }
    // The +z face spans x 4..6 and y 0..3 of the wall.
    expect(Math.min(...front.map((p) => p[0]))).toBeCloseTo(4)
    expect(Math.max(...front.map((p) => p[0]))).toBeCloseTo(6)
    expect(Math.min(...front.map((p) => p[1]))).toBeCloseTo(0)
    expect(Math.max(...front.map((p) => p[1]))).toBeCloseTo(3)
    // End faces run across the thickness, tops along the wall and across.
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(normal.getX(i)) > 0.5) expect(Math.abs(uv.getX(i))).toBeCloseTo(0.1)
      if (Math.abs(normal.getY(i)) > 0.5) expect(Math.abs(uv.getY(i))).toBeCloseTo(0.1)
    }
  })
})

describe('outsideFaceParts and mergeWallParts', () => {
  const firstNormalZ = (geo: THREE.BufferGeometry, from = 0) =>
    geo.getAttribute('normal').getZ(geo.getIndex()!.getX(from))

  test('left = the +z face, right = the -z face; the rest stays inside', () => {
    const left = outsideFaceParts(new THREE.BoxGeometry(1, 1, 1), 'left')
    expect(left.inside.getIndex()!.count).toBe(30)
    expect(left.outside!.getIndex()!.count).toBe(6)
    expect(firstNormalZ(left.outside!)).toBe(1)
    const right = outsideFaceParts(new THREE.BoxGeometry(1, 1, 1), 'right')
    expect(firstNormalZ(right.outside!)).toBe(-1)
  })

  test('geometry that is not a plain box has no outside part', () => {
    const plane = new THREE.PlaneGeometry(1, 1)
    expect(outsideFaceParts(plane, 'left')).toEqual({ inside: plane, outside: null })
  })

  test("a wall's pieces become one geometry: inside then outside, two groups", () => {
    const a = outsideFaceParts(new THREE.BoxGeometry(1, 2, 0.2), 'left')
    const b = outsideFaceParts(new THREE.BoxGeometry(1, 2, 0.2).translate(2, 0, 0), 'left')
    const merged = mergeWallParts([a.inside, b.inside], [a.outside!, b.outside!])
    expect(merged.groups).toEqual([
      { start: 0, count: 60, materialIndex: 0 },
      { start: 60, count: 12, materialIndex: 1 },
    ])
    expect(firstNormalZ(merged, 60)).toBe(1)
  })

  test('without outside faces: one geometry, no groups (one draw call)', () => {
    const merged = mergeWallParts([new THREE.BoxGeometry(1, 1, 1)])
    expect(merged.groups).toEqual([])
    const two = mergeWallParts([new THREE.BoxGeometry(1, 1, 1), new THREE.BoxGeometry(1, 1, 1)])
    expect(two.getIndex()!.count).toBe(72)
    expect(two.groups).toEqual([])
  })
})

describe('SurfaceLibrary', () => {
  const renderer = {} as THREE.WebGLRenderer

  test('one shared material per surface; unknown ids share a plain colour', () => {
    const lib = new SurfaceLibrary()
    const wall = lib.material('wall-default', '#000')
    expect(lib.material('wall-default', '#000')).toBe(wall)
    expect(wall.userData.shared).toBe(true)
    expect(wall.color.getHexString()).toBe('f1ede6')
    const odd = lib.material('mystery', '#123456')
    expect(odd.color.getHexString()).toBe('123456')
    expect(lib.material('other', '#123456')).toBe(odd)
  })

  test('textures load once attached, only for surfaces in use, each file once', async () => {
    const lib = new SurfaceLibrary('/app/')
    const urls: string[] = []
    let finish: () => void = () => {}
    const done = new Promise<void>((resolve) => (finish = resolve))
    const load = vi.fn(async (url: string) => {
      urls.push(url)
      await done
      return new THREE.Texture()
    })
    // Asked for before a renderer: nothing loads yet.
    const wood = lib.material('floor-wood', '#000')
    expect(load).not.toHaveBeenCalled()
    lib.attach(renderer, load)
    lib.attach(renderer, load)
    expect(urls.sort()).toEqual([
      '/app/textures/oak-floor/color.ktx2',
      '/app/textures/oak-floor/normal.ktx2',
      '/app/textures/oak-floor/roughness.ktx2',
    ])
    expect(lib.loading()).toBe(3)
    // Asked for after: loads at once. Two walls of the same plaster share its files.
    const paint = lib.material('wall-default', '#000')
    const classic = lib.material('wall-classic', '#000')
    lib.material('wall-classic', '#000')
    expect(load).toHaveBeenCalledTimes(5)
    expect(lib.loading()).toBe(7)
    expect(urls).not.toContain('/app/textures/tile-floor/color.ktx2')

    finish()
    await vi.waitFor(() => expect(lib.loading()).toBe(0))
    expect(wood.map?.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(wood.map?.repeat.x).toBeCloseTo(1 / SURFACES['floor-wood'].tileM)
    expect(wood.map?.wrapS).toBe(THREE.RepeatWrapping)
    expect(wood.normalMap).not.toBeNull()
    expect(wood.roughnessMap).not.toBeNull()
    expect(paint.map).toBeNull()
    expect(paint.normalScale.x).toBe(SURFACES['wall-default'].normalScale)
    expect(classic.normalMap).toBe(paint.normalMap)
    expect(classic.color.getHexString()).not.toBe(paint.color.getHexString())

    lib.dispose()
    // Fresh materials after a dispose (the canvas came back), loading again once attached.
    expect(lib.material('floor-wood', '#000')).not.toBe(wood)
    lib.attach(renderer, load)
    expect(load).toHaveBeenCalledTimes(8)
  })

  test('a texture that fails to load leaves the plain colour', async () => {
    const lib = new SurfaceLibrary()
    lib.attach(renderer, async () => {
      throw new Error('404')
    })
    const tile = lib.material('floor-tile', '#000')
    expect(lib.loading()).toBe(3)
    await vi.waitFor(() => expect(lib.loading()).toBe(0))
    expect(tile.map).toBeNull()
  })
})

test('walls and floors get the surfaces; an outside face its own material', () => {
  const lib = new SurfaceLibrary()
  const objects = buildSceneObjectsFromSceneV1(
    {
      walls: [
        {
          id: 'w',
          start: { x: 0, z: 0 },
          end: { x: 4, z: 0 },
          thickness: 0.2,
          height: 2.5,
          materialId: 'wall-default',
          exteriorSide: 'right',
          exteriorMaterialId: 'wall-exterior',
        },
        { id: 'in', start: { x: 0, z: 0 }, end: { x: 0, z: 3 }, thickness: 0.1, height: 2.5 },
      ],
      rooms: [
        {
          id: 'r',
          floorPolygon: [
            { x: 0, z: 0 },
            { x: 4, z: 0 },
            { x: 4, z: 3 },
          ],
          materialId: 'floor-tile',
        },
      ],
      materials: [{ id: 'wall-default', color: '#ffffff' }],
    },
    lib,
  )
  const meshOf = (id: string) => {
    let mesh: THREE.Mesh | null = null
    objects
      .find((o) => o.id === id)!
      .object3d.traverse((c) => {
        if (!mesh && (c as THREE.Mesh).isMesh) mesh = c as THREE.Mesh
      })
    return mesh as unknown as THREE.Mesh
  }
  // One mesh per wall (its pieces merged), the outside face its own material.
  expect(objects.find((o) => o.id === 'w')!.object3d.children).toHaveLength(1)
  expect(meshOf('w').material).toEqual([
    lib.material('wall-default', ''),
    lib.material('wall-exterior', ''),
  ])
  expect(meshOf('in').material).toBe(lib.material('', '#e8e8e8'))
  const floor = meshOf('r')
  expect(floor.material).toBe(lib.material('floor-tile', ''))
  // The floor faces up.
  floor.updateMatrixWorld(true)
  const up = new THREE.Vector3(0, 0, 1).transformDirection(floor.matrixWorld)
  expect(up.y).toBeCloseTo(1)
})

test('doors, windows and ceilings: merged per material, not selectable, glass casts no shadow', () => {
  const lib = new SurfaceLibrary()
  const objects = buildSceneObjectsFromSceneV1(
    {
      walls: [
        {
          id: 'w',
          start: { x: 0, z: 0 },
          end: { x: 4, z: 0 },
          thickness: 0.2,
          height: 2.6,
          openings: [
            { id: 'd', type: 'door', center: 0.3, width: 0.9, height: 2.1, sillHeight: 0 },
            { id: 'v', type: 'window', center: 0.7, width: 1, height: 1.2, sillHeight: 0.9 },
          ],
        },
        { id: 'w2', start: { x: 4, z: 0 }, end: { x: 4, z: 3 }, thickness: 0.2, height: 2.7 },
      ],
      rooms: [
        {
          id: 'r',
          floorPolygon: [
            { x: 0, z: 0 },
            { x: 4, z: 0 },
            { x: 4, z: 3 },
            { x: 0, z: 3 },
          ],
        },
      ],
    },
    lib,
  )
  // One decor object per wall with openings (the dollhouse hides them with it).
  expect(objects.filter((o) => o.id.startsWith('doors-windows')).map((o) => o.id)).toEqual([
    fixturesId('w'),
  ])
  const fixtures = objects.find((o) => o.id === fixturesId('w'))!
  expect(fixtures.decor).toBe(true)
  const parts = Object.fromEntries(fixtures.object3d.children.map((c) => [c.name, c as THREE.Mesh]))
  expect(Object.keys(parts).sort()).toEqual(['frame', 'glass', 'handle', 'leaf'])
  expect(parts.glass.castShadow).toBe(false)
  expect(parts.frame.castShadow).toBe(true)
  expect(parts.handle.material).toBe(lib.material('fixture-metal', ''))
  // The door's leaf stands out on the wall's right: -z for a wall along +x
  // (its left is the normal (-dz, dx) = +z), as the 2D plan draws it.
  const leafBox = new THREE.Box3().setFromObject(parts.leaf)
  expect(leafBox.max.z).toBeCloseTo(-0.1)
  expect(leafBox.min.z).toBeCloseTo(-0.9)
  expect(leafBox.max.x).toBeCloseTo(0.3 * 4 - 0.45 + 0.05 + 0.04)

  const ceilings = objects.find((o) => o.id === 'ceilings')!
  expect(ceilings.decor).toBe(true)
  const ceiling = ceilings.object3d as THREE.Mesh
  expect(ceiling.castShadow).toBe(false)
  const box = new THREE.Box3().setFromObject(ceiling)
  // At the tallest wall's height, facing down.
  expect(box.min.y).toBeCloseTo(2.7)
  expect(ceiling.geometry.getAttribute('normal').getY(0)).toBeCloseTo(-1)
  // Walls and floors stay selectable.
  expect(objects.filter((o) => !o.decor).map((o) => o.id)).toEqual(['w', 'w2', 'r'])
})
