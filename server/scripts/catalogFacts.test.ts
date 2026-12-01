import { describe, expect, test } from 'vitest'
import type { CatalogItem } from '../services/recommender/types'
import {
  catalogItems,
  imageSize,
  itemsWithoutRole,
  modelStats,
  readGlb,
  roleCoverage,
  spread,
  styleCoverage,
} from './catalogFacts'

// A binary glTF from a JSON object and an optional binary chunk.
function glb(json: object, bin?: Buffer, version = 2): Buffer {
  const pad = (b: Buffer, fill: number) =>
    Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])
  const chunk = (data: Buffer, type: number) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(data.length, 0)
    head.writeUInt32LE(type, 4)
    return Buffer.concat([head, data])
  }
  const parts = [chunk(pad(Buffer.from(JSON.stringify(json)), 0x20), 0x4e4f534a)]
  if (bin) parts.push(chunk(pad(bin, 0), 0x004e4942))
  const body = Buffer.concat(parts)
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(version, 4)
  header.writeUInt32LE(12 + body.length, 8)
  return Buffer.concat([header, body])
}

function png(width: number, height: number): Buffer {
  const b = Buffer.alloc(33)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}

function ktx2(width: number, height: number): Buffer {
  const b = Buffer.alloc(80)
  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b)
  b.writeUInt32LE(width, 20)
  b.writeUInt32LE(height, 24)
  return b
}

// SOI, an APP0 segment, then a baseline frame (SOF0) of height × width.
function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00])
  const sof = Buffer.alloc(19)
  sof.writeUInt16BE(0xffc0, 0)
  sof.writeUInt16BE(17, 2)
  sof[4] = 8
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof])
}

describe('readGlb', () => {
  test('splits the JSON and binary chunks', () => {
    const { json, bin } = readGlb(glb({ asset: { version: '2.0' } }, Buffer.from([1, 2, 3, 4])))
    expect(json).toEqual({ asset: { version: '2.0' } })
    expect([...bin!]).toEqual([1, 2, 3, 4])
  })

  test('refuses what is not a version 2 GLB with JSON', () => {
    expect(() => readGlb(Buffer.from('{"asset":{}} plain JSON glTF'))).toThrow('not a GLB')
    expect(() => readGlb(glb({}, undefined, 1))).toThrow('version 1')
    const noJson = glb({})
    noJson.writeUInt32LE(0x004e4942, 16) // the only chunk claims to be binary
    expect(() => readGlb(noJson)).toThrow('no JSON chunk')
  })
})

describe('modelStats', () => {
  const accessors = [{ count: 8 }, { count: 36 }, { count: 6 }, { count: 4 }]
  const mesh = (primitives: object[]) => ({ primitives })

  test('counts the triangles the default scene draws', () => {
    const stats = modelStats(
      glb({
        scene: 0,
        scenes: [{ nodes: [0, 2] }],
        nodes: [{ mesh: 0, children: [1] }, { mesh: 1 }, { mesh: 0 }, { mesh: 1 }],
        meshes: [
          // 36 indices = 12 triangles.
          mesh([{ indices: 1, attributes: { POSITION: 0 } }]),
          // 6 vertices, no indices = 2 triangles; a strip of 4 = 2; lines draw none.
          mesh([
            { attributes: { POSITION: 2 } },
            { mode: 5, attributes: { POSITION: 3 } },
            { mode: 1, attributes: { POSITION: 3 } },
          ]),
        ],
        accessors,
        materials: [{}, {}],
        extensionsUsed: ['KHR_texture_basisu', 'EXT_meshopt_compression'],
      }),
    )
    // Node 3 is not in the scene; mesh 0 is drawn twice (nodes 0 and 2).
    expect(stats.triangles).toBe(12 + 2 + 2 + 0 + 12)
    expect(stats.vertices).toBe(8 + 6 + 4 + 4 + 8)
    expect(stats.meshes).toBe(2)
    expect(stats.primitives).toBe(4)
    expect(stats.materials).toBe(2)
    expect(stats.extensions).toEqual(['EXT_meshopt_compression', 'KHR_texture_basisu'])
  })

  test('a node in its own subtree counts once; a missing scene draws nothing', () => {
    const json = {
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, children: [0, 7] }],
      meshes: [mesh([{ indices: 1, attributes: { POSITION: 0 } }])],
      accessors,
    }
    expect(modelStats(glb(json)).triangles).toBe(12)
    expect(modelStats(glb({ ...json, scene: 3 })).triangles).toBe(0)
    expect(modelStats(glb({})).triangles).toBe(0)
  })

  test('measures embedded images and counts external ones', () => {
    const image = png(1024, 512)
    const big = ktx2(256, 2048)
    const bin = Buffer.concat([image, Buffer.alloc(3), big])
    const stats = modelStats(
      glb(
        {
          textures: [{ source: 0 }, { source: 1 }, { source: 2 }],
          images: [{ bufferView: 0 }, { bufferView: 1 }, { uri: 'wood.jpg' }],
          bufferViews: [
            { byteLength: image.length },
            { byteOffset: image.length + 3, byteLength: big.length },
          ],
        },
        bin,
      ),
    )
    expect(stats.textures).toBe(3)
    expect(stats.imageBytes).toBe(image.length + big.length)
    expect(stats.maxTextureSize).toBe(2048)
    expect(stats.externalImages).toBe(1)
  })
})

describe('imageSize', () => {
  test('reads PNG, KTX2 and JPEG sizes', () => {
    expect(imageSize(png(300, 200))).toBe(300)
    expect(imageSize(ktx2(128, 512))).toBe(512)
    expect(imageSize(jpeg(640, 480))).toBe(640)
  })

  test('is 0 for anything else', () => {
    expect(imageSize(Buffer.from('not an image at all, just text'))).toBe(0)
    const broken = jpeg(640, 480)
    broken[2] = 0x00 // the first marker is not a marker
    expect(imageSize(broken)).toBe(0)
    expect(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(0)
  })
})

describe('roleCoverage', () => {
  const item = (id: string, tags: string[], roomTypes: string[], sized = true): CatalogItem => ({
    id,
    name: id,
    category: null,
    fileUrl: `${id}.glb`,
    thumbnailUrl: null,
    dimensions: sized ? { x: 1, y: 1, z: 1 } : null,
    roomTypes,
    tags,
    placement: 'floor',
    styles: [],
    credit: null,
  })
  const catalog = [
    item('double', ['bed', 'double'], ['bedroom']),
    item('unsized', ['bed'], ['bedroom'], false),
    item('sofa', ['sofa'], ['living', 'bedroom']),
    item('bear', ['toy'], ['bedroom']),
  ]

  test('lists the items that fill each kit role, per room type', () => {
    const rows = roleCoverage(catalog)
    const row = (room: string, role: string) =>
      rows.find((r) => r.roomType === room && r.role === role)
    expect(row('bedroom', 'bed')).toEqual({
      roomType: 'bedroom',
      role: 'bed',
      weight: 1,
      items: ['double'], // an item without a size is never suggested
    })
    expect(row('living', 'sofa')?.items).toEqual(['sofa'])
    expect(row('living', 'bed')).toBeUndefined() // not in the living room's kit
    expect(row('kitchen', 'fridge')?.items).toEqual([])
  })

  test('finds the items no role suggests', () => {
    // The sofa suits the bedroom too, but a bedroom kit has no sofa: used by the living room.
    expect(itemsWithoutRole(catalog)).toEqual(['unsized', 'bear'])
  })

  test('counts the items of each style per role, highest weight first', () => {
    const styled: CatalogItem[] = [
      { ...item('double', ['bed'], ['bedroom']), styles: ['classic'] },
      { ...item('plant', ['plant'], ['living', 'bedroom']), styles: ['modern', 'classic'] },
      { ...item('bunk', ['bed'], ['bedroom']), styles: ['simple'] },
    ]
    const rows = styleCoverage(styled, ['simple', 'modern', 'classic'])
    expect(rows[0].weight).toBe(1)
    expect(rows.find((r) => r.role === 'bed')).toEqual({
      role: 'bed',
      weight: 1,
      byStyle: { simple: 1, modern: 0, classic: 1 },
    })
    // One plant, two styles; counted once per style although it suits two rooms.
    expect(rows.find((r) => r.role === 'plant')?.byStyle).toEqual({
      simple: 0,
      modern: 1,
      classic: 1,
    })
    expect(rows.find((r) => r.role === 'fridge')?.byStyle).toEqual({
      simple: 0,
      modern: 0,
      classic: 0,
    })
    const weights = rows.map((r) => r.weight)
    expect([...weights].sort((a, b) => b - a)).toEqual(weights)
  })

  test("reads a catalog file's items as seeded (file defaults, item overrides)", () => {
    const credit = { author: 'K', license: 'CC0-1.0' as const, url: 'https://k.test/' }
    const items = catalogItems({
      source: 'kit',
      credit,
      styles: ['simple'],
      items: [
        {
          slug: 'a',
          name: 'A',
          category: 'Living',
          model: 'a.glb',
          dimensions: { x: 1, y: 1, z: 1 },
          roomTypes: ['living'],
        },
        {
          slug: 'b',
          name: 'B',
          category: 'Living',
          model: 'b.glb',
          preview: 'b.webp',
          dimensions: { x: 1, y: 1, z: 1 },
          roomTypes: ['living'],
          tags: ['sofa'],
          placement: 'wall',
          styles: ['modern'],
        },
      ],
    })
    expect(items[0]).toMatchObject({
      id: 'kit-a',
      thumbnailUrl: null,
      tags: [],
      placement: 'floor',
      styles: ['simple'],
      credit,
    })
    expect(items[1]).toMatchObject({
      id: 'kit-b',
      thumbnailUrl: 'b.webp',
      tags: ['sofa'],
      placement: 'wall',
      styles: ['modern'],
    })
    const noCredit = catalogItems({ source: 'kit', styles: ['simple'], items: [] })
    expect(noCredit).toEqual([])
  })
})

describe('spread', () => {
  test('min, median, p90, max and total', () => {
    expect(spread([5, 1, 3, 2, 4, 6, 7, 8, 9, 10])).toEqual({
      min: 1,
      median: 6,
      p90: 10,
      max: 10,
      total: 55,
    })
    expect(spread([])).toEqual({ min: 0, median: 0, p90: 0, max: 0, total: 0 })
  })
})
