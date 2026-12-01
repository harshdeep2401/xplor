import { describe, expect, it } from 'vitest'
import type { ModelStats } from '../catalogFacts'
import { BUDGET, budgetProblems } from './budget'
import {
  catalogOf,
  itemProblems,
  median,
  reportMarkdown,
  sizeMismatch,
  turnedFootprint,
  type BuiltItem,
} from './entries'
import type { SourceItem } from './sources'

const stats = (over: Partial<ModelStats> = {}): ModelStats => ({
  bytes: 400 * 1024,
  triangles: 5000,
  vertices: 3000,
  meshes: 1,
  primitives: 1,
  materials: 1,
  textures: 3,
  imageBytes: 300 * 1024,
  maxTextureSize: 1024,
  externalImages: 0,
  extensions: ['KHR_draco_mesh_compression', 'KHR_texture_basisu'],
  ...over,
})

const item = (slug: string, over: Partial<SourceItem> = {}): SourceItem => ({
  slug,
  name: slug,
  category: 'Living',
  roomTypes: ['living'],
  tags: ['sofa'],
  placement: 'floor',
  styles: ['modern'],
  from: { polyhaven: slug },
  ...over,
})

const credit = {
  title: 'Sofa',
  author: 'A',
  license: 'CC0-1.0' as const,
  url: 'https://polyhaven.com/a/s',
}
const size = { x: 1.8, y: 0.7, z: 0.8 }
const built = (slug: string, over: Partial<BuiltItem> = {}): BuiltItem => ({
  item: item(slug),
  credit,
  dimensions: size,
  stated: size,
  stats: stats(),
  trianglesIn: 5000,
  textures: [
    {
      name: 'n',
      kind: 'normal',
      from: { width: 1024, height: 1024, bytes: 1 },
      to: { width: 512, height: 512, bytes: 200 * 1024 },
    },
  ],
  ...over,
})

describe('budget', () => {
  it('passes a model within it and names each excess', () => {
    expect(budgetProblems(stats())).toEqual([])
    expect(
      budgetProblems(
        stats({
          bytes: BUDGET.maxBytes + 1,
          triangles: 30_000,
          maxTextureSize: 2048,
          materials: 4,
          externalImages: 1,
        }),
      ),
    ).toEqual([
      'file 1024 kB > 1024 kB',
      '30000 triangles > 20000',
      'texture 2048 px > 1024',
      '4 materials > 3',
      '1 image(s) not embedded',
    ])
  })

  it('gives a hero piece the larger triangle budget', () => {
    expect(budgetProblems(stats({ triangles: 30_000 }), true)).toEqual([])
    expect(budgetProblems(stats({ triangles: 60_000 }), true)).toEqual(['60000 triangles > 50000'])
  })
})

describe('sizes', () => {
  it('matches within 1 cm or 2 %, the footprint either way round', () => {
    expect(sizeMismatch(size, null)).toEqual([])
    expect(sizeMismatch({ x: 1.805, y: 0.705, z: 0.8 }, size)).toEqual([])
    expect(sizeMismatch({ x: 0.8, y: 0.7, z: 1.8 }, size)).toEqual([])
    expect(sizeMismatch({ x: 1.8, y: 0.9, z: 0.8 }, size)).toEqual([
      'height: measured 0.900 m, source says 0.700 m',
    ])
    expect(sizeMismatch({ x: 2.5, y: 0.7, z: 0.8 }, size)).toEqual([
      'footprint: measured 2.500 m × 0.800 m, source says 1.800 m × 0.800 m',
    ])
  })

  it('sees a footprint turned from the stated one, unless it is square', () => {
    expect(turnedFootprint({ x: 0.8, y: 0.7, z: 1.8 }, size)).toBe(true)
    expect(turnedFootprint(size, size)).toBe(false)
    expect(turnedFootprint(size, null)).toBe(false)
    const square = { x: 1, y: 0.4, z: 1 }
    expect(turnedFootprint(square, square)).toBe(false)
  })
})

describe('catalog entries', () => {
  it('writes entries in the catalog file shape, with or without previews', () => {
    const sources = { source: 'xplor', items: [item('sofa-a')] }
    const catalog = catalogOf(sources, [built('sofa-a')], true)
    expect(catalog.source).toBe('xplor')
    expect(catalog.styles).toEqual(['modern'])
    expect(catalog.items[0]).toEqual({
      slug: 'sofa-a',
      name: 'sofa-a',
      category: 'Living',
      model: 'sofa-a.glb',
      preview: 'sofa-a.webp',
      dimensions: size,
      roomTypes: ['living'],
      tags: ['sofa'],
      placement: 'floor',
      credit,
      styles: ['modern'],
    })
    expect(catalogOf(sources, [built('sofa-a')], false).items[0].preview).toBeUndefined()
    expect(catalogOf(sources, [], false).styles).toEqual(['simple'])
  })

  it('reports each item against the budget, and the median', () => {
    const items = [
      built('a'),
      built('b', { stats: stats({ triangles: 20_000 }), trianglesIn: 80_000, previewBytes: 6000 }),
    ]
    const report = reportMarkdown(items)
    expect(report).toContain(
      '| a | 1.80 × 0.70 × 0.80 | 400 kB | 5000 | 1 | 1 | normal 512 200 kB | — |',
    )
    expect(report).toContain('| b |')
    expect(report).toContain('20000 (from 80000)')
    expect(report).toContain('6 kB |')
    expect(report).toContain('Every item fits.')
    expect(reportMarkdown([built('c', { textures: [] })])).toContain('| none |')
  })

  it('lists over-budget items, size problems, unfixed turns and a large median', () => {
    const big = stats({ bytes: 900 * 1024 })
    const problems = itemProblems([
      built('a', { stats: big }),
      built('b', { stats: big, dimensions: { x: 0.8, y: 0.7, z: 1.8 } }),
      built('c', {
        stats: big,
        dimensions: { x: 0.8, y: 0.7, z: 1.8 },
        item: item('c', { fix: { rotateY: 90 } }),
      }),
      built('d', { stats: stats({ triangles: 25_000 }), stated: { x: 1.8, y: 1.2, z: 0.8 } }),
    ])
    expect(problems).toEqual([
      "b: turned 90° from the source's size: check its front in the thumbnail and set fix.rotateY",
      'd: 25000 triangles > 20000',
      'd: size height: measured 0.700 m, source says 1.200 m',
      'median file 900 kB > 512 kB',
    ])
    expect(reportMarkdown([built('d', { stats: stats({ triangles: 25_000 }) })])).toContain(
      'Problems:\n- d: 25000 triangles > 20000',
    )
  })

  it('takes the median of odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBe(0)
  })
})
