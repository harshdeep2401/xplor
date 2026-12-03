// Shared bits of the 3D measurements (playwright.perf.config.ts).
import fs from 'fs'
import path from 'path'
import type { Page } from '@playwright/test'
import { isStyle } from '@xplor/home'
import type { Api } from '../e2e/fixtures'

export const RESULTS_DIR = path.join(import.meta.dirname, 'results')

// PERF_STYLE=modern|scandinavian|classic measures the realism scene restyled to
// that style (P5.6: the realistic catalog's models, from R2) instead of Kenney.
export async function applyPerfStyle(api: Api, projectId: string): Promise<string> {
  const style = process.env.PERF_STYLE
  if (!style) return 'kenney'
  if (!isStyle(style)) throw new Error(`PERF_STYLE: unknown style ${style}`)
  const swapped = await api.restyle(projectId, style)
  console.log(`restyled to ${style}: ${swapped} pieces swapped`)
  return style
}

export function writeResult(name: string, data: unknown): string {
  fs.mkdirSync(RESULTS_DIR, { recursive: true })
  const file = path.join(RESULTS_DIR, name)
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  return file
}

// The GPU and driver the browser actually renders with (to tell the real GPU
// from software rendering).
export const gpuName = (page: Page) =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return 'no WebGL2'
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  })

export interface ImageDiff {
  width: number
  height: number
  // Pixels where any colour channel differs at all / by more than 8 of 255.
  changed: number
  changedOver8: number
  maxDelta: number
}

// Compare two PNGs pixel by pixel, decoded by the browser (no image library).
export async function diffPngs(page: Page, a: Buffer, b: Buffer): Promise<ImageDiff> {
  return page.evaluate(
    async ([a64, b64]) => {
      const decode = async (data: string) => {
        const blob = await (await fetch(`data:image/png;base64,${data}`)).blob()
        const bitmap = await createImageBitmap(blob)
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(bitmap, 0, 0)
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
      }
      const [x, y] = await Promise.all([decode(a64), decode(b64)])
      if (x.width !== y.width || x.height !== y.height) {
        return { width: x.width, height: x.height, changed: -1, changedOver8: -1, maxDelta: 255 }
      }
      let changed = 0
      let changedOver8 = 0
      let maxDelta = 0
      for (let i = 0; i < x.data.length; i += 4) {
        let delta = 0
        for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(x.data[i + c] - y.data[i + c]))
        if (delta > 0) changed++
        if (delta > 8) changedOver8++
        if (delta > maxDelta) maxDelta = delta
      }
      return { width: x.width, height: x.height, changed, changedOver8, maxDelta }
    },
    [a.toString('base64'), b.toString('base64')] as const,
  )
}
