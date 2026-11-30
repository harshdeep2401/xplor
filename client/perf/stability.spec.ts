// Is the 3D view's picture the same every time? Decides how the screenshot
// baselines (e2e/look3d.spec.ts) are taken and with what tolerance. For each
// camera preset it compares the first shot with:
//   - 9 more shots in the same page (camera moved away and back)
//   - a shot after a reload (a new WebGL context)
//   - the first shot of the previous run, if there is one (a new browser)
// Run it twice: npm run perf:stability; npm run perf:stability
import fs from 'fs'
import path from 'path'
import { test } from '../e2e/fixtures'
import { canvasShot, lookFrom, openRealismScene } from '../e2e/scene3d'
import { cameraPresets, type CameraPreset } from '../e2e/realismScene'
import { RESULTS_DIR, diffPngs, gpuName, writeResult, type ImageDiff } from './measure'

const presets = Object.keys(cameraPresets) as CameraPreset[]

test('the same scene draws the same picture', async ({ page, api, user: _user }, info) => {
  test.setTimeout(600_000)
  const project = info.project.name
  const shotsDir = path.join(RESULTS_DIR, 'stability')
  fs.mkdirSync(shotsDir, { recursive: true })
  const compare = await page.context().newPage()

  const projectId = await openRealismScene(page, api)
  const firsts = new Map<CameraPreset, Buffer>()
  const sameRun: Record<string, ImageDiff[]> = {}
  for (const preset of presets) {
    await lookFrom(page, preset)
    const first = await canvasShot(page)
    firsts.set(preset, first)
    sameRun[preset] = []
    for (let i = 0; i < 9; i++) {
      await lookFrom(page, presets[(presets.indexOf(preset) + 1) % presets.length])
      await lookFrom(page, preset)
      sameRun[preset].push(await diffPngs(compare, first, await canvasShot(page)))
    }
  }

  await page.goto(`/editor/${projectId}`)
  await page.waitForFunction(() => window.__xplor3d !== undefined)
  await page.evaluate(() => window.__xplor3d!.whenReady())
  const afterReload: Record<string, ImageDiff> = {}
  const previousRun: Record<string, ImageDiff | null> = {}
  for (const preset of presets) {
    await lookFrom(page, preset)
    const first = firsts.get(preset)!
    afterReload[preset] = await diffPngs(compare, first, await canvasShot(page))
    const file = path.join(shotsDir, `${project}-${preset}.png`)
    previousRun[preset] = fs.existsSync(file)
      ? await diffPngs(compare, fs.readFileSync(file), first)
      : null
    fs.writeFileSync(file, first)
  }

  const worst = (diffs: ImageDiff[]) =>
    diffs.reduce(
      (w, d) => ({
        changed: Math.max(w.changed, d.changed),
        changedOver8: Math.max(w.changedOver8, d.changedOver8),
        maxDelta: Math.max(w.maxDelta, d.maxDelta),
      }),
      { changed: 0, changedOver8: 0, maxDelta: 0 },
    )
  const summary = Object.fromEntries(
    presets.map((p) => [
      p,
      {
        sameRun: worst(sameRun[p]),
        afterReload: afterReload[p],
        previousRun: previousRun[p],
      },
    ]),
  )
  const gpu = await gpuName(page)
  const file = writeResult(`stability-${project}-${Date.now()}.json`, { project, gpu, summary })
  console.log(`${project} (${gpu}) → ${file}`)
  console.log(JSON.stringify(summary, null, 1))
})
