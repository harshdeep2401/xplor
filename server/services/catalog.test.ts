import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest'

// The catalog reads the Asset table; a fake prisma stands in for it.
const findMany = vi.fn()
const upsert = vi.fn()
const deleteMany = vi.fn()
vi.mock('../config/db', () => ({ prisma: { asset: { findMany, upsert, deleteMany } } }))

const { listCatalog, creditLines } = await import('./catalog')
const { logger } = await import('../config/logger')
const { readCatalog, catalogProblems, seedCatalog, assetRows, catalogInStep, CATALOG_FILE } =
  await import('./catalogSeed')

beforeEach(() => {
  vi.clearAllMocks()
})

const row = (id: string, metadata: unknown) => ({
  id,
  name: id,
  category: 'living',
  fileUrl: `/static/${id}.glb`,
  thumbnailUrl: null,
  metadata,
})

const credit = {
  title: 'Modern Arm Chair 01',
  author: 'A. Maker',
  license: 'CC-BY-4.0',
  url: 'https://example.com/models/arm-chair',
}

describe('listCatalog', () => {
  test('maps rows to catalog items, fills defaults, skips broken rows, and caches', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    findMany.mockResolvedValueOnce([
      row('a', {
        dimensions: { x: 1, y: 1, z: 1 },
        roomTypes: ['living'],
        placement: 'wall',
        styles: ['modern'],
        credit,
      }),
      // Seeded before P5.1: a free-text licence, no credit or styles.
      row('b', { license: 'CC0 1.0 (Kenney Furniture Kit 2.0, www.kenney.nl)' }),
      row('c', { roomTypes: ['garage'] }),
      row('d', null),
    ])
    const items = await listCatalog()
    expect(items.map((i) => i.id)).toEqual(['a', 'b', 'd'])
    expect(items[0]).toMatchObject({
      placement: 'wall',
      roomTypes: ['living'],
      tags: [],
      styles: ['modern'],
      credit,
    })
    expect(items[1]).toMatchObject({ styles: [], credit: null })
    expect(items[2]).toMatchObject({ dimensions: null, placement: 'floor', roomTypes: [] })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ assetId: 'c' }),
      'Skipping a broken catalog item',
    )

    // Served from the cache for the next minute.
    expect(await listCatalog()).toBe(items)
    expect(findMany).toHaveBeenCalledTimes(1)
  })
})

describe('the catalog file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'))
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  test('the real catalog is valid and its files exist', () => {
    const catalog = readCatalog()
    expect(catalog.items.length).toBeGreaterThanOrEqual(100)
    expect(catalogProblems(catalog)).toEqual([])
  })

  test('schema problems are listed; duplicate slugs and missing files are caught', () => {
    const bad = path.join(tmp, 'bad.json')
    fs.writeFileSync(
      bad,
      JSON.stringify({
        source: 'x',
        styles: ['simple'],
        items: [
          {
            slug: 'a',
            name: 'A',
            category: 'c',
            model: 'm',
            dimensions: { x: 9, y: 1, z: 1 },
            roomTypes: ['den'],
          },
        ],
      }),
    )
    expect(() => readCatalog(bad)).toThrow(/bad\.json is invalid/)

    // Only the allowed licences, over https.
    const item = {
      slug: 'a',
      name: 'A',
      category: 'c',
      model: 'm.glb',
      dimensions: { x: 1, y: 1, z: 1 },
      roomTypes: ['living'],
    }
    for (const wrong of [
      { ...credit, license: 'CC-BY-NC-4.0' },
      { ...credit, url: 'http://example.com/a' },
      { ...credit, author: '' },
    ]) {
      fs.writeFileSync(
        bad,
        JSON.stringify({ source: 'x', styles: ['simple'], items: [{ ...item, credit: wrong }] }),
      )
      expect(() => readCatalog(bad), JSON.stringify(wrong)).toThrow(/bad\.json is invalid/)
    }
    fs.writeFileSync(bad, JSON.stringify({ source: 'x', styles: ['gothic'], items: [] }))
    expect(() => readCatalog(bad)).toThrow(/bad\.json is invalid/)

    const real = readCatalog(CATALOG_FILE)
    const twice = { ...real, items: [real.items[0], { ...real.items[0], model: 'nope.glb' }] }
    expect(catalogProblems(twice)).toEqual([
      `"${real.items[0].slug}": duplicate slug`,
      `"${real.items[0].slug}": missing model file models/nope.glb`,
    ])

    // Every item needs a credit: its own or the file's.
    const uncredited = { ...real, credit: undefined, items: [real.items[0]] }
    expect(catalogProblems(uncredited)).toEqual([
      `"${real.items[0].slug}": no credit (author, licence, url)`,
    ])
    const own = { ...uncredited, items: [{ ...real.items[0], credit }] }
    expect(catalogProblems(own as never)).toEqual([])
  })

  test('seeding upserts every item under a stable id and removes stale ones', async () => {
    deleteMany.mockResolvedValueOnce({ count: 3 })
    const catalog = readCatalog()
    const result = await seedCatalog({ asset: { upsert, deleteMany } } as never, catalog)
    expect(result).toEqual({ seeded: catalog.items.length, removed: 3 })
    const first = upsert.mock.calls[0][0]
    expect(first.where.id).toBe(`${catalog.source}-${catalog.items[0].slug}`)
    expect(first.create.metadata).toMatchObject({
      source: catalog.source,
      styles: ['simple'],
      credit: {
        author: 'Kenney',
        license: 'CC0-1.0',
        url: 'https://kenney.nl/assets/furniture-kit',
      },
    })
    expect(first.create.metadata).not.toHaveProperty('license')
    expect(deleteMany.mock.calls[0][0].where.id.startsWith).toBe(`${catalog.source}-`)
  })
})

describe('assetRows', () => {
  test("an item's own credit and styles win over the file's", () => {
    const real = readCatalog()
    const [a, b] = real.items
    const rows = assetRows({
      ...real,
      items: [a, { ...b, credit: credit as never, styles: ['modern', 'scandinavian'] }],
    })
    expect(rows[0].metadata).toMatchObject({ styles: ['simple'], credit: real.credit })
    expect(rows[1].metadata).toMatchObject({ styles: ['modern', 'scandinavian'], credit })
    expect(rows[1]).toMatchObject({
      id: `kenney-${b.slug}`,
      fileUrl: `/static/furniture/models/${b.model}`,
    })
    // A file without a credit seeds items without one (catalogProblems refuses it first).
    const none = assetRows({ ...real, credit: undefined, items: [a] })
    expect(none[0].metadata).not.toHaveProperty('credit')
  })
})

describe('creditLines', () => {
  const item = (name: string, c: typeof credit | null) => ({
    id: name,
    name,
    category: null,
    fileUrl: '',
    thumbnailUrl: null,
    dimensions: null,
    roomTypes: [],
    tags: [],
    placement: 'floor' as const,
    styles: [],
    credit: c as never,
  })
  const kit = {
    title: 'Furniture Kit 2.0',
    author: 'Kenney',
    license: 'CC0-1.0',
    url: 'https://kenney.nl/assets/furniture-kit',
  }

  test('one line per work with its items, sorted by author; uncredited rows left out', () => {
    const lines = creditLines([
      item('Sofa', kit),
      item('Arm chair', credit),
      item('Bed', kit),
      item('Bed', kit),
      item('Old row', null),
    ])
    expect(lines).toEqual([
      {
        ...credit,
        licenseName: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        items: ['Arm chair'],
      },
      {
        ...kit,
        licenseName: 'CC0 1.0',
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        items: ['Bed', 'Sofa'],
      },
    ])
  })

  test('same author: sorted by title, untitled first', () => {
    const lines = creditLines([
      item('B', { ...credit, title: 'Zebra rug', url: 'https://example.com/z' }),
      item('A', { ...credit, title: undefined as never, url: 'https://example.com/u' }),
      item('C', { ...credit, title: 'Arm chair' }),
    ])
    expect(lines.map((l) => l.items[0])).toEqual(['A', 'C', 'B'])
  })
})

describe('catalogInStep', () => {
  test('true only when every row matches, whatever the JSON key order', async () => {
    const catalog = readCatalog()
    const rows = assetRows(catalog).map((r) => ({
      ...r,
      // Stored JSON comes back with its keys in another order.
      metadata: Object.fromEntries(Object.entries(r.metadata).reverse()),
    }))
    const prisma = (found: unknown[]) => ({ asset: { findMany: async () => found } }) as never
    expect(await catalogInStep(prisma(rows), catalog)).toBe(true)
    expect(await catalogInStep(prisma(rows.slice(1)), catalog)).toBe(false)
    const old = rows.map((r, i) =>
      i === 0 ? { ...r, metadata: { ...r.metadata, credit: undefined, license: 'CC0' } } : r,
    )
    expect(await catalogInStep(prisma(old), catalog)).toBe(false)
  })
})
