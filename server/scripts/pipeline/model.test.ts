import { Document, type Mesh, type NodeIO } from '@gltf-transform/core'
import { KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions'
import { getBounds } from '@gltf-transform/functions'
import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { imageSize } from '../catalogFacts'
import {
  buildModel,
  createIO,
  encodeOptions,
  fitSize,
  normalise,
  sceneSize,
  sceneTriangles,
  textureKind,
} from './model'

// A box from (0,0,0) to (sx, sy, sz): 8 corners, 12 triangles, with UVs.
function boxMesh(doc: Document, sx: number, sy: number, sz: number): Mesh {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer()
  const corners: number[] = []
  const uvs: number[] = []
  for (let i = 0; i < 8; i++) {
    corners.push(i & 1 ? sx : 0, i & 2 ? sy : 0, i & 4 ? sz : 0)
    uvs.push(i & 1 ? 1 : 0, i & 2 ? 1 : 0)
  }
  const faces = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ]
  const indices = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(corners)).setBuffer(buffer),
    )
    .setAttribute(
      'TEXCOORD_0',
      doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer),
    )
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer),
    )
  return doc.createMesh('box').addPrimitive(prim)
}

// An n × n grid of quads (2 n² triangles), gently curved so it can't
// collapse to two triangles.
function gridMesh(doc: Document, n: number): Mesh {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer()
  const positions: number[] = []
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = i / n
      const z = j / n
      positions.push(x, 0.1 * Math.sin(x * 6) * Math.cos(z * 6), z)
    }
  }
  const indices: number[] = []
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i
      indices.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2)
    }
  }
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer),
    )
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(buffer),
    )
  return doc.createMesh('grid').addPrimitive(prim)
}

// A patterned PNG, its own per name (a single colour would be pruned into a
// material factor, two equal images merged into one).
function png(width: number, height: number, seed: number, solid = false): Promise<Uint8Array> {
  const pixels = Buffer.alloc(width * height * 3)
  for (let i = 0; i < pixels.length; i++) pixels[i] = solid ? 128 : (i * 37 + seed * 101) % 256
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer()
    .then((b) => new Uint8Array(b))
}

async function texture(doc: Document, name: string, w: number, h: number, solid = false) {
  return doc
    .createTexture(name)
    .setImage(await png(w, h, name.length, solid))
    .setMimeType('image/png')
}

// A 100 × 50 × 80 cm box, 10 cm off its parent, under a parent that scales
// centimetres to metres and is moved away from the origin.
function centimetreModel(): Document {
  const doc = new Document()
  doc.createBuffer()
  const child = doc
    .createNode('box')
    .setMesh(boxMesh(doc, 100, 50, 80))
    .setTranslation([10, 0, 0])
  const parent = doc
    .createNode('cm')
    .setScale([0.01, 0.01, 0.01])
    .setTranslation([5, 2, -3])
    .addChild(child)
  doc.createScene('scene').addChild(parent)
  return doc
}

let io: NodeIO

beforeAll(async () => {
  // The Basis encoder prints a line per UASTC mip level.
  vi.spyOn(console, 'log').mockImplementation(() => {})
  io = await createIO()
})

describe('normalise', () => {
  it('bakes the nodes into the mesh with the base centre at the origin', async () => {
    const doc = centimetreModel()
    await normalise(doc)
    expect(sceneSize(doc)).toEqual({ x: 1, y: 0.5, z: 0.8 })
    const { min, max } = getBounds(doc.getRoot().listScenes()[0])
    expect(min[1]).toBeCloseTo(0, 6)
    expect((min[0] + max[0]) / 2).toBeCloseTo(0, 6)
    expect((min[2] + max[2]) / 2).toBeCloseTo(0, 6)
    // One node, no transform left: the geometry itself is in metres.
    const nodes = doc.getRoot().listScenes()[0].listChildren()
    expect(nodes).toHaveLength(1)
    expect(nodes[0].getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  })

  it('applies a hand fix: scale and a quarter turn', async () => {
    const doc = new Document()
    doc.createBuffer()
    doc.createScene().addChild(doc.createNode().setMesh(boxMesh(doc, 100, 50, 80)))
    await normalise(doc, { scale: 0.01, rotateY: 90 })
    expect(sceneSize(doc)).toEqual({ x: 0.8, y: 0.5, z: 1 })
  })

  it('scales uniformly to a stated height or width (unknown units)', async () => {
    const box = () => {
      const doc = new Document()
      doc.createBuffer()
      doc.createScene().addChild(doc.createNode().setMesh(boxMesh(doc, 200, 100, 80)))
      return doc
    }
    const tall = box()
    await normalise(tall, { height: 0.5 })
    expect(sceneSize(tall)).toEqual({ x: 1, y: 0.5, z: 0.4 })
    // Width is measured after the turn: x is the old depth.
    const wide = box()
    await normalise(wide, { rotateY: 90, width: 0.4 })
    expect(sceneSize(wide)).toEqual({ x: 0.4, y: 0.5, z: 1 })
  })

  it('measures to the millimetre as plain decimals', async () => {
    const doc = new Document()
    doc.createBuffer()
    doc.createScene().addChild(doc.createNode().setMesh(boxMesh(doc, 1.80712, 0.7094, 0.81801)))
    await normalise(doc)
    expect(JSON.stringify(sceneSize(doc))).toBe('{"x":1.807,"y":0.709,"z":0.818}')
  })

  it('keeps the transforms of a mesh two nodes share', async () => {
    const doc = new Document()
    doc.createBuffer()
    const mesh = boxMesh(doc, 1, 1, 1)
    doc
      .createScene()
      .addChild(doc.createNode('a').setMesh(mesh))
      .addChild(doc.createNode('b').setMesh(mesh).setTranslation([2, 0, 0]))
    await normalise(doc)
    expect(sceneSize(doc)).toEqual({ x: 3, y: 1, z: 1 })
    const xs = doc
      .getRoot()
      .listScenes()[0]
      .listChildren()
      .map((n) => n.getWorldMatrix()[12])
      .sort((p, q) => p - q)
    expect(xs).toEqual([-1.5, 0.5])
  })

  it('refuses a file with no scene', async () => {
    await expect(normalise(new Document())).rejects.toThrow('no scene')
  })
})

describe('textures', () => {
  it('tells normal maps, colours and data apart', () => {
    expect(textureKind(['normalTexture'], null)).toBe('normal')
    expect(textureKind(['baseColorTexture'], 'srgb')).toBe('color')
    expect(textureKind(['emissiveTexture'], 'srgb')).toBe('color')
    expect(textureKind(['metallicRoughnessTexture', 'occlusionTexture'], null)).toBe('data')
  })

  it('fits the size per side in multiples of 4, never enlarging', () => {
    expect(fitSize(1024, 1024, 512)).toEqual({ width: 512, height: 512 })
    expect(fitSize(2048, 1024, 1024)).toEqual({ width: 1024, height: 512 })
    expect(fitSize(1000, 750, 512)).toEqual({ width: 512, height: 384 })
    expect(fitSize(256, 128, 1024)).toEqual({ width: 256, height: 128 })
    expect(fitSize(6, 2, 1024)).toEqual({ width: 4, height: 4 })
  })

  it('encodes normals as UASTC and colour as sRGB ETC1S', () => {
    expect(encodeOptions('normal')).toMatchObject({ isUASTC: true, needSupercompression: true })
    expect(encodeOptions('color')).toMatchObject({
      isUASTC: false,
      isPerceptual: true,
      isSetKTX2SRGBTransferFunc: true,
    })
    expect(encodeOptions('data')).toMatchObject({ isUASTC: false, isPerceptual: false })
  })
})

describe('buildModel', () => {
  it('writes a Draco + KTX2 GLB in metres, measured, each texture at its size', async () => {
    const doc = centimetreModel()
    const material = doc
      .createMaterial('m')
      .setBaseColorTexture(await texture(doc, 'colour', 64, 32))
      .setNormalTexture(await texture(doc, 'normal', 64, 64))
      .setMetallicRoughnessTexture(await texture(doc, 'roughness', 64, 64))
    for (const p of doc.getRoot().listMeshes()[0].listPrimitives()) p.setMaterial(material)

    const built = await buildModel(io, doc, { textureSize: { color: 32, normal: 16, data: 8 } })

    expect(built.dimensions).toEqual({ x: 1, y: 0.5, z: 0.8 })
    expect(built.trianglesIn).toBe(12)
    expect(built.trianglesOut).toBe(12)
    expect(built.stats.triangles).toBe(12)
    expect(built.stats.extensions).toEqual(
      expect.arrayContaining(['KHR_draco_mesh_compression', 'KHR_texture_basisu']),
    )
    expect(built.textures.map((t) => [t.name, t.kind, t.to.width, t.to.height])).toEqual([
      ['colour', 'color', 32, 16],
      ['normal', 'normal', 16, 16],
      ['roughness', 'data', 8, 8],
    ])

    // Read back: decodes, and is still in metres around the origin.
    const back = await io.readBinary(built.glb)
    const { min, max } = getBounds(back.getRoot().listScenes()[0])
    expect(max[0] - min[0]).toBeCloseTo(1, 3)
    expect(min[1]).toBeCloseTo(0, 3)
    expect((min[2] + max[2]) / 2).toBeCloseTo(0, 3)
    const images = back.getRoot().listTextures()
    expect(images.map((t) => t.getMimeType())).toEqual(['image/ktx2', 'image/ktx2', 'image/ktx2'])
    expect(images.map((t) => imageSize(Buffer.from(t.getImage()!)))).toEqual([32, 16, 8])
  }, 60_000)

  it('converts a specular / glossiness material (three.js shows it white)', async () => {
    const doc = centimetreModel()
    const diffuse = await texture(doc, 'diffuse', 32, 32)
    const specGloss = doc
      .createExtension(KHRMaterialsPBRSpecularGlossiness)
      .createPBRSpecularGlossiness()
      .setDiffuseTexture(diffuse)
    const material = doc
      .createMaterial('old')
      .setExtension('KHR_materials_pbrSpecularGlossiness', specGloss)
    for (const p of doc.getRoot().listMeshes()[0].listPrimitives()) p.setMaterial(material)

    const built = await buildModel(io, doc)
    expect(built.stats.extensions).not.toContain('KHR_materials_pbrSpecularGlossiness')
    const back = await io.readBinary(built.glb)
    const out = back.getRoot().listMaterials()[0]
    expect(out.getBaseColorTexture()?.getMimeType()).toBe('image/ktx2')
  }, 60_000)

  it('drops animations so every node is baked (a turned node is measured loosely)', async () => {
    const doc = new Document()
    const buffer = doc.createBuffer()
    const node = doc
      .createNode('door')
      .setMesh(boxMesh(doc, 1, 2, 0.5))
      .setRotation([0, Math.SQRT1_2, 0, Math.SQRT1_2])
    doc.createScene().addChild(node)
    const times = doc
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Float32Array([0, 1]))
    const values = doc
      .createAccessor()
      .setType('VEC4')
      .setArray(new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]))
    times.setBuffer(buffer)
    values.setBuffer(buffer)
    const sampler = doc.createAnimationSampler().setInput(times).setOutput(values)
    doc
      .createAnimation('open')
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(node)
          .setTargetPath('rotation')
          .setSampler(sampler),
      )

    const built = await buildModel(io, doc)
    const back = await io.readBinary(built.glb)
    expect(back.getRoot().listAnimations()).toEqual([])
    for (const n of back.getRoot().listNodes()) {
      expect(n.getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    }
    // The quarter turn is baked into the mesh: width and depth swapped.
    expect(built.dimensions).toEqual({ x: 0.5, y: 2, z: 1 })
  }, 60_000)

  it('turns a single-colour texture into the material colour', async () => {
    const doc = centimetreModel()
    const material = doc
      .createMaterial('m')
      .setBaseColorTexture(await texture(doc, 'flat', 16, 16, true))
    for (const p of doc.getRoot().listMeshes()[0].listPrimitives()) p.setMaterial(material)
    const built = await buildModel(io, doc)
    expect(built.textures).toEqual([])
    expect(built.stats.textures).toBe(0)
    const back = await io.readBinary(built.glb)
    const colour = back.getRoot().listMaterials()[0].getBaseColorFactor()
    expect(colour.slice(0, 3).every((c) => c > 0.1 && c < 0.5)).toBe(true)
  }, 60_000)

  it('simplifies a model over its triangle budget, a hero only over the larger one', async () => {
    const make = () => {
      const doc = new Document()
      doc.createBuffer()
      doc.createScene().addChild(doc.createNode().setMesh(gridMesh(doc, 150)))
      return doc
    }
    const plain = await buildModel(io, make())
    expect(plain.trianglesIn).toBe(45_000)
    expect(plain.trianglesOut).toBeLessThanOrEqual(20_000)
    expect(plain.trianglesOut).toBeGreaterThan(1_000)
    expect(plain.stats.triangles).toBe(plain.trianglesOut)
    expect(plain.textures).toEqual([])

    const hero = await buildModel(io, make(), { hero: true })
    expect(hero.trianglesOut).toBe(45_000)
  }, 60_000)

  it('allows more error until a rough model fits, then re-centres and measures it', async () => {
    // A grid with 2 cm of bumps: at the finest error limit (~1 mm here) the
    // simplifier stops far above the budget.
    const doc = new Document()
    doc.createBuffer()
    const mesh = gridMesh(doc, 150)
    const pos = mesh.listPrimitives()[0].getAttribute('POSITION')!
    const array = pos.getArray() as Float32Array
    for (let i = 1; i < array.length; i += 3) array[i] = 0.02 * Math.sin(i * 12.9898) ** 2
    doc.createScene().addChild(doc.createNode().setMesh(mesh))

    const built = await buildModel(io, doc)
    expect(built.trianglesOut).toBeLessThanOrEqual(20_000)
    const back = await io.readBinary(built.glb)
    const { min, max } = getBounds(back.getRoot().listScenes()[0])
    expect(min[1]).toBeCloseTo(0, 3)
    expect((min[0] + max[0]) / 2).toBeCloseTo(0, 3)
    expect(built.dimensions.x).toBeCloseTo(max[0] - min[0], 3)
    expect(built.dimensions.y).toBeCloseTo(max[1] - min[1], 3)
  }, 60_000)

  it('takes a per-item texture side over the defaults', async () => {
    const doc = centimetreModel()
    const material = doc
      .createMaterial('m')
      .setBaseColorTexture(await texture(doc, 'colour', 64, 64))
      .setNormalTexture(await texture(doc, 'normal-map', 64, 64))
    for (const p of doc.getRoot().listMeshes()[0].listPrimitives()) p.setMaterial(material)
    const built = await buildModel(io, doc, { textureSize: { color: 16 } })
    // Colour from the item; the normal map keeps the default (512, never enlarged: 64).
    expect(built.textures.map((t) => [t.kind, t.to.width])).toEqual([
      ['color', 16],
      ['normal', 64],
    ])
  }, 60_000)

  it('counts the triangles the scene draws', () => {
    const doc = new Document()
    doc.createBuffer()
    const mesh = boxMesh(doc, 1, 1, 1)
    doc
      .createScene()
      .addChild(doc.createNode().setMesh(mesh))
      .addChild(doc.createNode().setMesh(mesh))
    expect(sceneTriangles(doc)).toBe(24)
  })
})
