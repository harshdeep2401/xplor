// Thumbnails for the models the asset pipeline built (P5.2), and the check
// that each loads in Chrome through the editor's loader: geometry decoded
// (Draco), textures transcoded to a GPU format (KTX2), the size the catalog
// states, the origin at the base centre, no errors on the page.
// Run by the server's `npm run catalog:build` (playwright.catalog.config.ts).
import fs from 'fs'
import path from 'path'
import { expect, test } from '@playwright/test'
import type { ThumbnailResult } from '../src/editor/catalog/thumbnailPage'

const out = process.env.CATALOG_OUT
if (!out) throw new Error('Set CATALOG_OUT (run it from the server: npm run catalog:build).')

interface Entry {
  slug: string
  model: string
  dimensions: { x: number; y: number; z: number }
}
const catalog = JSON.parse(fs.readFileSync(path.join(out, 'catalog.json'), 'utf8')) as {
  items: Entry[]
}
const wanted = (process.env.CATALOG_SLUGS ?? '').split(',').filter(Boolean)
const items = wanted.length ? catalog.items.filter((i) => wanted.includes(i.slug)) : catalog.items

// The pipeline measures to the millimetre; the browser reads quantised
// (Draco) positions.
const SIZE_TOLERANCE_M = 0.005

for (const item of items) {
  test(item.slug, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    // Errors only: three logs the GPU driver's shader-compiler warnings.
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
        errors.push(m.text())
      }
    })
    // A file that didn't load (a decoder, say), by its address.
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
    })
    await page.goto('/catalog-thumbnail.html')
    await page.waitForFunction(() => typeof window.__thumbnail === 'function')

    const glb = fs.readFileSync(path.join(out, 'models', item.model))
    const result: ThumbnailResult = await page.evaluate(
      (data) => window.__thumbnail!(data),
      glb.toString('base64'),
    )

    expect(result.meshes).toBeGreaterThan(0)
    expect(result.triangles).toBeGreaterThan(0)
    expect(result.compressedTextures).toBe(result.textures)
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(Math.abs(result.size[axis] - item.dimensions[axis])).toBeLessThan(SIZE_TOLERANCE_M)
      expect(Math.abs(result.base[axis])).toBeLessThan(SIZE_TOLERANCE_M)
    }
    expect(errors).toEqual([])

    const webp = Buffer.from(result.webp.replace(/^data:image\/webp;base64,/, ''), 'base64')
    expect(webp.subarray(8, 12).toString('latin1')).toBe('WEBP')
    fs.mkdirSync(path.join(out, 'previews'), { recursive: true })
    fs.writeFileSync(path.join(out, 'previews', `${item.slug}.webp`), webp)
    console.log(
      `${item.slug}: ${result.meshes} meshes, ${result.triangles} triangles, ` +
        `${result.compressedTextures}/${result.textures} textures compressed, ${webp.length} B preview`,
    )
  })
}
