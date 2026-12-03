import { describe, expect, test } from 'vitest'
import type { Catalog } from '../../services/catalogSeed'
import { catalogBaseUrl, hashedName, objectKey, remoteCatalog } from './publish'

const built: Catalog = {
  source: 'xplor',
  styles: ['modern'],
  items: [
    {
      slug: 'sofa-a',
      name: 'Sofa A',
      category: 'Living',
      model: 'sofa-a.glb',
      preview: 'sofa-a.webp',
      dimensions: { x: 2, y: 0.8, z: 0.9 },
      roomTypes: ['living'],
      placement: 'floor',
    },
    {
      slug: 'lamp-b',
      name: 'Lamp B',
      category: 'Lighting',
      model: 'lamp-b.glb',
      dimensions: { x: 0.3, y: 1.5, z: 0.3 },
      roomTypes: ['living'],
      placement: 'floor',
    },
  ],
}

describe('publish', () => {
  test('files are named by their content', () => {
    const a = hashedName('sofa-a', 'glb', Buffer.from('one'))
    expect(a).toMatch(/^sofa-a-[0-9a-f]{12}\.glb$/)
    expect(hashedName('sofa-a', 'glb', Buffer.from('one'))).toBe(a)
    expect(hashedName('sofa-a', 'glb', Buffer.from('two'))).not.toBe(a)
    expect(objectKey('models', a)).toBe(`catalog/models/${a}`)
  })

  test('the base URL is the https public address plus the catalog folder', () => {
    expect(catalogBaseUrl('https://pub-x.r2.dev')).toBe('https://pub-x.r2.dev/catalog')
    expect(catalogBaseUrl('https://cdn.example.com/')).toBe('https://cdn.example.com/catalog')
    expect(() => catalogBaseUrl('http://cdn.example.com')).toThrow(/https/)
    expect(() => catalogBaseUrl('not a url')).toThrow()
  })

  test('the catalog file names the published files and the base URL', () => {
    const names = new Map([
      ['sofa-a', { model: 'sofa-a-111111111111.glb', preview: 'sofa-a-222222222222.webp' }],
      ['lamp-b', { model: 'lamp-b-333333333333.glb' }],
    ])
    const out = remoteCatalog(built, names, 'https://cdn.example.com/catalog')
    expect(out.baseUrl).toBe('https://cdn.example.com/catalog')
    expect(out.items[0]).toMatchObject({
      model: 'sofa-a-111111111111.glb',
      preview: 'sofa-a-222222222222.webp',
      name: 'Sofa A',
    })
    expect(out.items[1]).not.toHaveProperty('preview')
    expect(() => remoteCatalog(built, new Map(), 'https://x.dev/catalog')).toThrow(/not published/)
  })
})
