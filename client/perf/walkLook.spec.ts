// How walk mode looks at eye height (P3.3), not a test: screenshots of the
// fixed realism scene from a few standing spots and their brightness, at High
// and Low quality, so a change to walk mode's light or camera is measured
// before / after on the same PC. Headless Chrome on the GPU, 1280 × 720 (the
// e2e baselines' size).
//
//   npx playwright test -c playwright.perf.config.ts --project=walk-look
//   (WALK_LOOK_LABEL=after names the run; the shots go to perf/results/walk-look/)
import fs from 'fs'
import path from 'path'
import type { Page } from '@playwright/test'
import type { WalkerPose } from '@xplor/home'
import { test } from '../e2e/fixtures'
import { canvasShot, openRealismScene } from '../e2e/scene3d'
import type { CameraView } from '../src/editor/scene/probe'
import { QUALITY_KEY } from '../src/pages/editor3d/useRenderQuality'
import { RESULTS_DIR, gpuName, writeResult } from './measure'

// Standing spots (plan metres; heading 0 = +x, π/2 = +y). null = walkStart.
type Spot = WalkerPose | null | { view: CameraView }
const SPOTS: Record<string, Spot> = {
  // The walk's start: the living room's centre, looking at the sofa.
  start: null,
  // In door d1, looking into the bedroom.
  doorway: { position: { x: 4.2, y: 1.75 }, heading: 0 },
  // In the bedroom, towards its sunny east window (win2) and the bed.
  bedroom: { position: { x: 6.0, y: 2.6 }, heading: -0.49 },
  // In the kitchen, towards its sunny south window (win3).
  kitchen: { position: { x: 7.9, y: 3.95 }, heading: 1.98 },
  // In the living room, towards its north window (win1, no sun on that side).
  living: { position: { x: 2.5, y: 4.0 }, heading: -Math.PI / 2 },
  // Looking down at where the sun lands through win2 / win3 (SUN shines from
  // +x, +y, high: the patch is 0.5 to 1.1 m in from the wall), at eye height.
  'bedroom-sun': { view: { position: [6.0, 1.6, 2.6], target: [7.8, 0.4, 1.2] } },
  'kitchen-sun': { view: { position: [7.9, 1.6, 3.95], target: [6.0, 0.2, 5.6] } },
}

export interface Brightness {
  // Mean luma (Rec. 709 on the sRGB values), 0..255.
  mean: number
  // Share of pixels darker than 40 / brighter than 235.
  dark: number
  bright: number
}

const brightness = (page: Page, png: Buffer): Promise<Brightness> =>
  page.evaluate(async (data) => {
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const px = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    let sum = 0
    let dark = 0
    let bright = 0
    const n = px.length / 4
    for (let i = 0; i < px.length; i += 4) {
      const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
      sum += y
      if (y < 40) dark++
      if (y > 235) bright++
    }
    const round = (v: number) => Math.round(v * 1000) / 1000
    return { mean: round(sum / n), dark: round(dark / n), bright: round(bright / n) }
  }, png.toString('base64'))

test('walk mode at eye height: shots and brightness', async ({ page, api, user: _user }) => {
  test.setTimeout(300_000)
  const label = process.env.WALK_LOOK_LABEL || 'run'
  const shotsDir = path.join(RESULTS_DIR, 'walk-look')
  fs.mkdirSync(shotsDir, { recursive: true })
  const projectId = await openRealismScene(page, api)
  const gpu = await gpuName(page)

  const results: Record<string, unknown> = {}
  for (const quality of ['high', 'low']) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [QUALITY_KEY, quality])
    await page.goto(`/editor/${projectId}`)
    await page.waitForFunction(() => window.__xplor3d !== undefined)
    await page.evaluate(() => window.__xplor3d!.whenReady())
    await page.evaluate(() => window.__xplor3d!.setMode('walk'))
    for (const [name, pose] of Object.entries(SPOTS)) {
      if (pose && 'view' in pose) {
        await page.evaluate((v) => window.__xplor3d!.setCamera(v), pose.view)
      } else if (pose) {
        await page.evaluate((p) => window.__xplor3d!.placeWalker(p), pose)
      }
      await page.evaluate(() => window.__xplor3d!.whenReady(5))
      const shot = await canvasShot(page)
      fs.writeFileSync(path.join(shotsDir, `${label}-${quality}-${name}.png`), shot)
      const at = await page.evaluate(() => window.__xplor3d!.walker())
      results[`${quality} ${name}`] = { ...(await brightness(page, shot)), at }
    }
  }
  const file = writeResult(`walk-look-${label}-${Date.now()}.json`, { gpu, label, results })
  console.log(`walk look (${label}) on ${gpu}:`, JSON.stringify(results, null, 1))
  console.log('written to', file)
})
