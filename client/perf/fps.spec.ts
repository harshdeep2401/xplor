// Frame rate of the fixed realism scene (e2e/realismScene.ts) on THIS
// machine's GPU: the camera turns once around the whole home (overview) and
// once inside the living room (inside), 3 runs each after a warm-up turn, and
// it walks at eye height from the living room through door d1 into the
// bedroom (walk, P3; 3 runs after a warm-up walk), and the same walk in walk
// mode (walk-mode, P3.2: side panels hidden, so a wider canvas; no grid), and
// the overview turn in the dollhouse (dollhouse, P3.5), at High and Low quality.
// Headed Chrome with vsync and the frame cap off (playwright.perf.config.ts).
// The numbers are relative: compare before / after a change on the same PC.
import { test } from '../e2e/fixtures'
import { walkRoutes } from '../e2e/realismScene'
import { openRealismScene } from '../e2e/scene3d'
import { EYE_HEIGHT, WALK_SPEED } from '@xplor/home'
import { summarizeFrames, type OrbitPath, type WalkRoute } from '../src/editor/scene/probe'
import { QUALITY_KEY } from '../src/pages/editor3d/useRenderQuality'
import { applyPerfStyle, gpuName, writeResult } from './measure'

const PATHS: Record<string, OrbitPath> = {
  overview: { target: [4.3, 0, 3.25], radius: 15, height: 9.5, seconds: 10 },
  inside: { target: [2.5, 1.2, 3.25], radius: 1.5, height: 1.6, seconds: 10 },
}
const WALKS: Record<string, WalkRoute> = {
  walk: { points: [...walkRoutes.livingToBedroom], eye: EYE_HEIGHT, speed: WALK_SPEED },
}
const RUNS = 3

test('frame rate of the realism scene', async ({ page, api, user: _user }, info) => {
  test.setTimeout(300_000)
  const projectId = await openRealismScene(page, api)
  const furniture = await applyPerfStyle(api, projectId)
  const gpu = await gpuName(page)
  const viewport = page.viewportSize()
  const dpr = await page.evaluate(() => window.devicePixelRatio)

  const results: Record<string, unknown> = {}
  for (const quality of ['high', 'low']) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [QUALITY_KEY, quality])
    await page.goto(`/editor/${projectId}`)
    await page.waitForFunction(() => window.__xplor3d !== undefined)
    await page.evaluate(() => window.__xplor3d!.whenReady())
    for (const [name, path] of Object.entries(PATHS)) {
      await page.evaluate((p) => window.__xplor3d!.orbit({ ...p, seconds: 3 }), path)
      const runs = []
      for (let i = 0; i < RUNS; i++) {
        const times = await page.evaluate((p) => window.__xplor3d!.orbit(p), path)
        runs.push(summarizeFrames(times))
      }
      const stats = await page.evaluate(() => window.__xplor3d!.stats())
      const fps = runs.map((r) => r.fps).sort((a, b) => a - b)
      results[`${quality} ${name}`] = { medianFps: fps[Math.floor(fps.length / 2)], runs, stats }
    }
    const walks = async (suffix: string) => {
      for (const [name, route] of Object.entries(WALKS)) {
        await page.evaluate((r) => window.__xplor3d!.walk(r), route)
        const runs = []
        for (let i = 0; i < RUNS; i++) {
          const times = await page.evaluate((r) => window.__xplor3d!.walk(r), route)
          runs.push(summarizeFrames(times))
        }
        const stats = await page.evaluate(() => window.__xplor3d!.stats())
        const fps = runs.map((r) => r.fps).sort((a, b) => a - b)
        const median = fps[Math.floor(fps.length / 2)]
        results[`${quality} ${name}${suffix}`] = { medianFps: median, runs, stats }
      }
    }
    await walks('')
    // The same walks in walk mode (P3.2).
    await page
      .getByRole('group', { name: 'View mode' })
      .getByRole('button', { name: 'Walk' })
      .click()
    await page.evaluate(() => window.__xplor3d!.whenReady())
    await walks('-mode')
    // The overview turn in the dollhouse (P3.4/P3.5): the cut walls change
    // as the camera goes round (a shadow redraw at each sector change).
    await page
      .getByRole('group', { name: 'View mode' })
      .getByRole('button', { name: 'Dollhouse' })
      .click()
    await page.evaluate(() => window.__xplor3d!.whenReady())
    const path = PATHS.overview
    await page.evaluate((p) => window.__xplor3d!.orbit({ ...p, seconds: 3 }), path)
    const runs = []
    for (let i = 0; i < RUNS; i++) {
      const times = await page.evaluate((p) => window.__xplor3d!.orbit(p), path)
      runs.push(summarizeFrames(times))
    }
    const stats = await page.evaluate(() => window.__xplor3d!.stats())
    const fps = runs.map((r) => r.fps).sort((a, b) => a - b)
    results[`${quality} dollhouse`] = { medianFps: fps[Math.floor(fps.length / 2)], runs, stats }
  }

  const data = { project: info.project.name, furniture, gpu, viewport, dpr, results }
  const file = writeResult(`fps-${info.project.name}-${furniture}-${Date.now()}.json`, data)
  console.log(`${gpu}, ${viewport?.width}×${viewport?.height} @${dpr} → ${file}`)
  console.log(JSON.stringify(results, null, 1))
})
