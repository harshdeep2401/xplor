// The 3D view's look and GPU cost on the fixed realism scene
// (e2e/realismScene.ts), so later work can't change them silently.
//   - screenshot baselines per camera preset (e2e/look3d.spec.ts-snapshots/,
//     Windows Chrome only until e2e runs in CI). Update them ON PURPOSE with
//     `npx playwright test look3d --update-snapshots` and show the new
//     pictures in the step's report.
//   - a ceiling on draw calls and triangles: holds on any machine.
// How stable the picture is, and so the tolerance below, was measured with
// `npm run perf:stability` (docs/plans/continue-p2.md, P2.1).
import { expect } from '@playwright/test'
import { test } from './fixtures'
import { canvasShot, lookFrom, openRealismScene } from './scene3d'
import { cameraPresets, type CameraPreset } from './realismScene'

const presets = Object.keys(cameraPresets) as CameraPreset[]

// Fixed ceilings for this 3-room scene (overview preset), a safe envelope for
// integrated laptop GPUs; P2.1 measured 68 draw calls and 3,451 triangles.
// Raise them only with a reason in the step's report.
const BUDGET = { drawCalls: 300, triangles: 500_000 }

test('the realism scene looks as it did, within the GPU budget', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openRealismScene(page, api)

  for (const preset of presets) {
    await lookFrom(page, preset)
    expect.soft(await canvasShot(page)).toMatchSnapshot(`${preset}.png`, {
      maxDiffPixelRatio: 0.002,
    })
  }

  await lookFrom(page, 'overview')
  const stats = await page.evaluate(() => window.__xplor3d!.stats())
  console.log('3D stats (overview, High):', JSON.stringify(stats))
  expect(stats.drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls)
  expect(stats.triangles).toBeLessThanOrEqual(BUDGET.triangles)

  // An idle view draws nothing (frameloop "demand"): no GPU work, no battery
  // drain on a laptop, while nobody moves anything.
  const before = await page.evaluate(() => window.__xplor3d!.frames())
  await page.waitForTimeout(1000)
  const idle = (await page.evaluate(() => window.__xplor3d!.frames())) - before
  console.log('3D frames drawn while idle for 1 s:', idle)
  expect(idle).toBe(0)

  // Low quality (for slower computers): same light, no ambient occlusion,
  // smaller shadows; cheaper, and still the same scene.
  await page.getByRole('group', { name: 'Quality' }).getByRole('button', { name: 'Low' }).click()
  await lookFrom(page, 'living')
  expect.soft(await canvasShot(page)).toMatchSnapshot('living-low.png', {
    maxDiffPixelRatio: 0.002,
  })
  await lookFrom(page, 'overview')
  const low = await page.evaluate(() => window.__xplor3d!.stats())
  console.log('3D stats (overview, Low):', JSON.stringify(low))
  expect(low.drawCalls).toBeLessThan(stats.drawCalls)

  expect(consoleErrors).toEqual([])
})
