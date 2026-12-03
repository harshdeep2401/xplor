// How long the 3D view takes to load its furniture (P5.0), not a test: the
// fixed realism scene (e2e/realismScene.ts) opened 3 times with the browser
// cache off, counting the furniture models and previews it downloads (files,
// bytes) and the time from opening the page to "everything loaded and drawn"
// (the test hook's whenReady). Headless Chrome on the GPU, 1280 × 720. The
// numbers are relative (Vite dev server on localhost, no network latency):
// compare catalogs on the same PC. Realistic models (P5) are measured against it.
//
//   npx playwright test -c playwright.perf.config.ts --project=load
import type { Response } from '@playwright/test'
import { test } from '../e2e/fixtures'
import { openRealismScene } from '../e2e/scene3d'
import { applyPerfStyle, gpuName, writeResult } from './measure'

const RUNS = 3
// The Kenney files (/static/furniture/...) and the realistic ones (R2, /catalog/...).
const KINDS = {
  models: /\/(furniture|catalog)\/models\//,
  previews: /\/(furniture|catalog)\/previews\//,
}

interface Download {
  files: number
  bytes: number
}

test('furniture download and load time of the realism scene', async ({
  page,
  api,
  user: _user,
}, info) => {
  test.setTimeout(180_000)
  const projectId = await openRealismScene(page, api)
  const furniture = await applyPerfStyle(api, projectId)
  const gpu = await gpuName(page)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

  const runs: { readyMs: number; modelsMs: number; models: Download; previews: Download }[] = []
  for (let i = 0; i < RUNS; i++) {
    const seen: Record<keyof typeof KINDS, Promise<number>[]> = { models: [], previews: [] }
    // Model downloads' window: first request sent → last response finished.
    const windows: Promise<[number, number]>[] = []
    const onResponse = (response: Response) => {
      for (const [kind, pattern] of Object.entries(KINDS) as [keyof typeof KINDS, RegExp][]) {
        if (!pattern.test(new URL(response.url()).pathname)) continue
        seen[kind].push(response.body().then((b) => b.length))
        if (kind === 'models') {
          windows.push(
            response.finished().then(() => {
              const t = response.request().timing()
              return [t.startTime, t.startTime + t.responseEnd]
            }),
          )
        }
      }
    }
    page.on('response', onResponse)
    const start = Date.now()
    await page.goto(`/editor/${projectId}`)
    await page.waitForFunction(() => window.__xplor3d !== undefined)
    await page.evaluate(() => window.__xplor3d!.whenReady())
    const readyMs = Date.now() - start
    page.off('response', onResponse)

    const sum = async (list: Promise<number>[]): Promise<Download> => {
      const sizes = await Promise.all(list)
      return { files: sizes.length, bytes: sizes.reduce((a, b) => a + b, 0) }
    }
    const spans = await Promise.all(windows)
    const modelsMs = spans.length
      ? Math.round(Math.max(...spans.map((s) => s[1])) - Math.min(...spans.map((s) => s[0])))
      : 0
    runs.push({
      readyMs,
      modelsMs,
      models: await sum(seen.models),
      previews: await sum(seen.previews),
    })
  }

  const median = (key: 'readyMs' | 'modelsMs') =>
    runs.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(RUNS / 2)]
  const data = {
    project: info.project.name,
    furniture,
    gpu,
    medianReadyMs: median('readyMs'),
    medianModelsMs: median('modelsMs'),
    runs,
  }
  const file = writeResult(`load-${furniture}-${Date.now()}.json`, data)
  console.log(`${gpu} → ${file}`)
  console.log(JSON.stringify(data, null, 1))
})
