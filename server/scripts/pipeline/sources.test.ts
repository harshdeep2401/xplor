import { describe, expect, it } from 'vitest'
import { parseSources, readSources } from './sources'

const item = {
  slug: 'sofa-a',
  name: 'Sofa',
  category: 'Living',
  roomTypes: ['living'],
  tags: ['sofa'],
  placement: 'floor',
  styles: ['modern'],
  from: { polyhaven: 'sofa_02' },
}

describe('catalog sources', () => {
  it('reads the committed sources file', () => {
    const sources = readSources()
    expect(sources.items.length).toBeGreaterThan(0)
    expect(new Set(sources.items.map((i) => i.slug)).size).toBe(sources.items.length)
  })

  it('accepts a Poly Haven item and a file item with a credit', () => {
    const credit = { author: 'A', license: 'CC-BY-4.0', url: 'https://example.com/m' }
    const sources = parseSources({
      source: 'xplor',
      items: [
        {
          ...item,
          hero: true,
          fix: { rotateY: 90 },
          textureSize: { color: 512 },
          ignoreStatedSize: true,
        },
        { ...item, slug: 'chair-b', from: { file: 'models/chair.glb' }, credit },
        { ...item, slug: 'toilet-c', from: { sketchfab: '0123456789abcdef0123456789abcdef' } },
      ],
    })
    expect(sources.items[1].credit?.license).toBe('CC-BY-4.0')
  })

  it('refuses a file item without a credit, a duplicate slug and unknown keys', () => {
    expect(() =>
      parseSources({ source: 'xplor', items: [{ ...item, from: { file: 'a.glb' } }] }),
    ).toThrow('needs a credit')
    expect(() => parseSources({ source: 'xplor', items: [item, item] })).toThrow('duplicate slug')
    const shortUid = { ...item, from: { sketchfab: '0123' } }
    expect(() => parseSources({ source: 'xplor', items: [shortUid] })).toThrow('invalid')
    const both = { ...item, fix: { height: 0.8, width: 1 } }
    expect(() => parseSources({ source: 'xplor', items: [both] })).toThrow('not both')
    const bigTexture = { ...item, textureSize: { color: 4096 } }
    expect(() => parseSources({ source: 'xplor', items: [bigTexture] })).toThrow('invalid')
    expect(() => parseSources({ source: 'xplor', items: [{ ...item, colour: 'red' }] })).toThrow(
      'invalid',
    )
  })

  it('refuses a licence that forbids commercial use, and a style that does not exist', () => {
    const nc = { author: 'A', license: 'CC-BY-NC-4.0', url: 'https://example.com/m' }
    expect(() => parseSources({ source: 'xplor', items: [{ ...item, credit: nc }] })).toThrow()
    expect(() =>
      parseSources({ source: 'xplor', items: [{ ...item, styles: ['baroque'] }] }),
    ).toThrow()
  })
})
