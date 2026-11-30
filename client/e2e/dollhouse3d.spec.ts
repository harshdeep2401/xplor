// Dollhouse (P3.4) on the fixed realism scene (e2e/realismScene.ts): the
// ceilings and the outside walls facing the camera are cut away with their
// doors and windows (from two sides: baselines), a click goes through a cut
// wall to the furniture behind it and editing works as in Edit, the GPU
// budget and no frames while idle, and every wall back in Edit.
import { expect, type Page } from '@playwright/test'
import { test } from './fixtures'
import { canvasShot, lookFrom, openRealismScene } from './scene3d'
import type { CameraView } from '../src/editor/scene/probe'

const BUDGET = { drawCalls: 300, triangles: 500_000 }

// The middle of the sofa's seat (world x, height, plan y) by the south wall.
const SOFA: [number, number, number] = [2.5, 0.6, 5.8]
// From above the north-west corner (the other side of overview's).
const NORTH_WEST: CameraView = { position: [-3.5, 7.5, -4.5], target: [4.3, 0, 3.25] }

const hidden = (page: Page) => page.evaluate(() => window.__xplor3d!.hiddenWalls().sort())

async function clickAt(page: Page, point: [number, number, number]) {
  const at = await page.evaluate((p) => window.__xplor3d!.screenPoint(p), point)
  await page.mouse.click(at.x, at.y)
}

test('dollhouse: the walls in front cut away, the rooms editable through them', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const projectId = await openRealismScene(page, api)
  const modes = page.getByRole('group', { name: 'View mode' })
  const objects = page.getByRole('heading', { name: 'Objects' }).locator('..')
  const sofa = objects.getByRole('button', { name: 'loungeSofa' })

  // In Edit, the south wall stands between the camera and the sofa: a click
  // there selects the wall.
  await lookFrom(page, 'overview')
  await clickAt(page, SOFA)
  await expect(page.getByText('Wall s1', { exact: true })).toBeVisible()
  await expect(sofa).toHaveAttribute('aria-pressed', 'false')
  expect(await hidden(page)).toEqual([])

  // Dollhouse, from overview's south-east corner: the east and south walls go.
  await modes.getByRole('button', { name: 'Dollhouse' }).click()
  await expect(modes.getByRole('button', { name: 'Dollhouse' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.evaluate(() => window.__xplor3d!.whenReady(5))
  expect(await hidden(page)).toEqual(['e1', 'e2', 's1', 's2'])
  // Editing stays: the side panels and the handles' modes are there.
  await expect(objects).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Transform mode' })).toBeVisible()
  // (The wall selected above has no handles: the picture is the room alone.)
  expect.soft(await canvasShot(page)).toMatchSnapshot('dollhouse-south-east.png', {
    maxDiffPixelRatio: 0.002,
  })

  const stats = await page.evaluate(() => window.__xplor3d!.stats())
  console.log('3D stats (dollhouse, High):', JSON.stringify(stats))
  expect(stats.drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls)
  expect(stats.triangles).toBeLessThanOrEqual(BUDGET.triangles)
  const before = await page.evaluate(() => window.__xplor3d!.frames())
  await page.waitForTimeout(1000)
  const idle = (await page.evaluate(() => window.__xplor3d!.frames())) - before
  console.log('3D frames drawn while idle for 1 s (dollhouse):', idle)
  expect(idle).toBe(0)

  // The other side: the north and west walls go instead.
  await page.evaluate((view) => {
    window.__xplor3d!.setCamera(view)
    return window.__xplor3d!.whenReady(5)
  }, NORTH_WEST)
  expect(await hidden(page)).toEqual(['n1', 'n2', 'w'])
  expect.soft(await canvasShot(page)).toMatchSnapshot('dollhouse-north-west.png', {
    maxDiffPixelRatio: 0.002,
  })

  // Back over the south-east: a click through the cut south wall selects the
  // sofa, and the arrow keys move it as in Edit.
  await lookFrom(page, 'overview')
  expect(await hidden(page)).toEqual(['e1', 'e2', 's1', 's2'])
  const startX = (await api.level(projectId)).items.find((i) => i.id === 'sofa')!.position.x
  await clickAt(page, SOFA)
  await expect(sofa).toHaveAttribute('aria-pressed', 'true')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft')
  await expect
    .poll(async () => (await api.level(projectId)).items.find((i) => i.id === 'sofa')!.position.x)
    .toBeCloseTo(startX - 0.1, 3)

  // Below 25° over the horizon the dollhouse lifts the camera.
  await page.evaluate(() => {
    window.__xplor3d!.setCamera({ position: [14, 1, 3.25], target: [4.3, 0, 3.25] })
    return window.__xplor3d!.whenReady(5)
  })
  const low = await page.evaluate(() => window.__xplor3d!.cameraPosition())
  const over = Math.atan2(low[1], Math.hypot(low[0] - 4.3, low[2] - 3.25))
  expect(over).toBeGreaterThanOrEqual((25 * Math.PI) / 180 - 1e-3)
  expect(await hidden(page)).toEqual(['e1', 'e2'])

  // Back to Edit: every wall is back.
  await modes.getByRole('button', { name: 'Edit' }).click()
  await page.evaluate(() => window.__xplor3d!.whenReady(5))
  expect(await hidden(page)).toEqual([])

  expect(consoleErrors).toEqual([])
})
