// Walk mode (P3.2) on the fixed realism scene (e2e/realismScene.ts): the
// Edit / Walk switch, walking through a door and back, a wall that stops the
// walker at its face, undo while walking, the real keyboard and mouse, the
// look at eye height (baselines), the GPU budget and no frames while standing
// still, walk mode's lens and the ceilings' sun shadows (P3.3, in the
// baselines), and the orbit camera and lens back on leaving.
// Moves are replayed through the test hook (walkKeys: fixed 1/60 s steps), so
// the positions are the same on any machine; one check uses the real keyboard.
import { expect } from '@playwright/test'
import { test } from './fixtures'
import { canvasShot, lookFrom, openRealismScene } from './scene3d'
import type { WalkerPose } from '@xplor/home'

const BUDGET = { drawCalls: 300, triangles: 500_000 }

test('walk through the home at eye height, then back to editing', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const projectId = await openRealismScene(page, api)
  const modes = page.getByRole('group', { name: 'View mode' })
  const room = page.getByRole('status', { name: 'Room' })
  const objects = page.getByRole('heading', { name: 'Objects' })

  // An edit to undo later: delete the plant from the object list.
  await page
    .getByRole('heading', { name: 'Objects' })
    .locator('..')
    .getByRole('button', { name: 'pottedPlant' })
    .click()
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await api.level(projectId)).items.length).toBe(12)

  await lookFrom(page, 'overview')
  const orbitCamera = await page.evaluate(() => window.__xplor3d!.cameraPosition())

  // Walk: the editing panels go, the walk starts in the living room (the
  // realism scene has no front door: the largest room's centre).
  await modes.getByRole('button', { name: 'Walk' }).click()
  await expect(modes.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'true')
  await expect(objects).toBeHidden()
  await expect(page.getByRole('toolbar', { name: 'Transform mode' })).toBeHidden()
  await expect(room).toHaveText('Living room')
  const start = await page.evaluate(() => window.__xplor3d!.walker())
  expect(start.position.x).toBeCloseTo(2.5, 1)
  expect(start.position.y).toBeCloseTo(3.25, 1)
  await page.evaluate(() => window.__xplor3d!.whenReady(5))
  const eye = await page.evaluate(() => window.__xplor3d!.cameraPosition())
  expect(eye[1]).toBeCloseTo(1.6, 5)
  // Walk mode's own lens (P3.3): wider, near plane close to the eye.
  expect(await page.evaluate(() => window.__xplor3d!.lens())).toEqual({ fov: 60, near: 0.05 })
  expect.soft(await canvasShot(page)).toMatchSnapshot('walk-living.png', {
    maxDiffPixelRatio: 0.002,
  })

  // Budget at eye height, and no frames while standing still.
  const stats = await page.evaluate(() => window.__xplor3d!.stats())
  console.log('3D stats (walk, High):', JSON.stringify(stats))
  expect(stats.drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls)
  expect(stats.triangles).toBeLessThanOrEqual(BUDGET.triangles)
  const before = await page.evaluate(() => window.__xplor3d!.frames())
  await page.waitForTimeout(1000)
  const idle = (await page.evaluate(() => window.__xplor3d!.frames())) - before
  console.log('3D frames drawn while standing still for 1 s (walk):', idle)
  expect(idle).toBe(0)

  // Through door d1 into the bedroom and back.
  const doorway: WalkerPose = { position: { x: 4.2, y: 1.75 }, heading: 0 }
  await page.evaluate((pose) => {
    window.__xplor3d!.placeWalker(pose)
    return window.__xplor3d!.whenReady(5)
  }, doorway)
  expect.soft(await canvasShot(page)).toMatchSnapshot('walk-doorway.png', {
    maxDiffPixelRatio: 0.002,
  })
  const inBedroom = await page.evaluate(() => window.__xplor3d!.walkKeys(['KeyW'], 1000))
  expect(inBedroom.position.x).toBeCloseTo(5.6, 3)
  await expect(room).toHaveText('Bedroom')
  const back = await page.evaluate(() => window.__xplor3d!.walkKeys(['KeyS'], 1000))
  expect(back.position.x).toBeCloseTo(4.2, 3)
  await expect(room).toHaveText('Living room')

  // Into the north wall (inner face y = 0.125): stops at its face.
  await page.evaluate(() =>
    window.__xplor3d!.placeWalker({ position: { x: 1.2, y: 1 }, heading: -Math.PI / 2 }),
  )
  const atWall = await page.evaluate(() =>
    window.__xplor3d!.walkKeys(['ArrowUp', 'ShiftLeft'], 2000),
  )
  expect(atWall.position.y).toBeCloseTo(0.375, 3)
  expect(atWall.position.x).toBeCloseTo(1.2, 3)

  // The real keyboard and mouse: W walks forward, dragging turns.
  await page.evaluate(() =>
    window.__xplor3d!.placeWalker({ position: { x: 2.5, y: 3 }, heading: Math.PI / 2 }),
  )
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(400)
  await page.keyboard.up('KeyW')
  const walked = await page.evaluate(() => window.__xplor3d!.walker())
  expect(walked.position.y).toBeGreaterThan(3.1)
  expect(walked.position.x).toBeCloseTo(2.5, 3)
  // Standing still again: no more frames.
  await page.waitForTimeout(200)
  const stopped = await page.evaluate(() => window.__xplor3d!.frames())
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.__xplor3d!.frames())).toBe(stopped)

  const box = (await page.locator('[data-testid="scene-3d"] canvas').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  const turned = await page.evaluate(() => window.__xplor3d!.walker())
  expect(turned.heading).toBeGreaterThan(walked.heading)
  // Esc frees a locked mouse in a real browser; here the page lets it go.
  await page.evaluate(() => document.exitPointerLock())

  // Undo works while walking (view-only otherwise): the plant is back.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await api.level(projectId)).items.length).toBe(13)

  // Back to Edit: the panels and the orbit camera return.
  await modes.getByRole('button', { name: 'Edit' }).click()
  await expect(objects).toBeVisible()
  await expect(room).toBeHidden()
  await page.evaluate(() => window.__xplor3d!.whenReady(5))
  const orbitAgain = await page.evaluate(() => window.__xplor3d!.cameraPosition())
  for (let i = 0; i < 3; i++) expect(orbitAgain[i]).toBeCloseTo(orbitCamera[i], 3)
  expect(await page.evaluate(() => window.__xplor3d!.lens())).toEqual({ fov: 50, near: 0.1 })

  // The navbar's "Walk through" (P3.5) enters walk mode at the walk start.
  await page.getByRole('button', { name: 'Walk through' }).click()
  await expect(modes.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'true')
  await expect(objects).toBeHidden()
  await expect(room).toHaveText('Living room')
  const again = await page.evaluate(() => window.__xplor3d!.walker())
  expect(again.position.x).toBeCloseTo(start.position.x, 5)
  expect(again.position.y).toBeCloseTo(start.position.y, 5)
  expect(again.heading).toBeCloseTo(start.heading, 5)
  await modes.getByRole('button', { name: 'Edit' }).click()
  await expect(objects).toBeVisible()

  expect(consoleErrors).toEqual([])
})
