import fs from 'fs'
import { expect } from '@playwright/test'
import { test } from './fixtures'
import { openPlanIn3D, openRealismScene, savedItems, showAllStyles } from './scene3d'

// The 3D view's keyboard and export: nudging, copy/paste, delete, undo, the
// handles' W/E/R modes, and downloading a GLB.

test('nudge with the arrow keys (it stays on the floor), copy, paste, delete, undo', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects } = await openPlanIn3D(page, api)

  // A small piece from the library (a copy of it must fit beside it: a big
  // suggested sofa's copy would go into a wall, and the rules refuse that).
  const name = 'Potted plant'
  await showAllStyles(page)
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill(name)
  await page
    .locator('[draggable="true"]', { hasText: new RegExp(`^${name}`) })
    .first()
    .dragTo(page.locator('canvas'))
  await objects.getByRole('button', { name }).click()
  await expect(objects.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBe(1)
  const [placed] = await savedItems(api, projectId)

  // Three nudges right: 15 cm along x, still standing on the floor.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect
    .poll(async () => (await savedItems(api, projectId))[0].position.x, { timeout: 15_000 })
    .toBeCloseTo(placed.position.x + 0.15, 3)
  const [nudged] = await savedItems(api, projectId)
  expect(nudged.position.elevation).toBeCloseTo(0, 5)
  expect(nudged.position.y).toBeCloseTo(placed.position.y, 5)

  // Shift+arrow nudges 20 cm: 1 m left, clear of the middle wall (x 5), which
  // the drop at the canvas centre lands near, so the copy (pasted ~0.55 m
  // right and down) has room.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft')
  await expect
    .poll(async () => (await savedItems(api, projectId))[0].position.x, { timeout: 15_000 })
    .toBeCloseTo(nudged.position.x - 1, 3)

  // Copy, paste (selects the copy), delete the copy, undo the delete.
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect(objects.getByRole('button', { name })).toHaveCount(2)
  await page.keyboard.press('Delete')
  await expect(objects.getByRole('button', { name })).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(objects.getByRole('button', { name })).toHaveCount(2)

  // W / E / R switch what the handles do.
  const modes = page.getByRole('toolbar', { name: 'Transform mode' })
  await page.keyboard.press('e')
  await expect(modes.getByRole('button', { name: /Rotate/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('r')
  await expect(modes.getByRole('button', { name: /Resize/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await modes.getByRole('button', { name: /Move/ }).click()
  await expect(modes.getByRole('button', { name: /Move/ })).toHaveAttribute('aria-pressed', 'true')

  expect(consoleErrors).toEqual([])
})

test('export the scene as a named GLB file, compressed textures included', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  // The realism scene restyled to modern: realistic furniture (Draco + KTX2,
  // from R2) and KTX2 floors and walls, which the export must decompress.
  const projectId = await openRealismScene(page, api)
  expect(await api.restyle(projectId, 'modern')).toBeGreaterThan(0)
  await page.reload()
  await page.waitForFunction(() => window.__xplor3d !== undefined)
  await page.evaluate(() => window.__xplor3d!.whenReady())

  await page.getByRole('button', { name: 'Export as GLB' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export Scene as GLB' })
  await dialog.getByLabel(/File name/).fill('my-flat')
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await dialog.getByRole('button', { name: 'Export' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('my-flat.glb')
  await expect(dialog).toBeHidden()

  // A GLB with its textures as images; small enough for the save's upload (50 MB).
  const bytes = fs.readFileSync((await file.path())!)
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('glTF')
  const jsonLength = bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as {
    images?: unknown[]
  }
  expect(json.images?.length ?? 0).toBeGreaterThan(0)
  expect(bytes.length).toBeLessThan(50 * 1024 * 1024)
  test.info().annotations.push({
    type: 'glb',
    description: `${(bytes.length / 1024 / 1024).toFixed(1)} MB, ${json.images?.length} images`,
  })
  console.log(`exported GLB: ${(bytes.length / 1024 / 1024).toFixed(1)} MB`)

  expect(consoleErrors).toEqual([])
})
