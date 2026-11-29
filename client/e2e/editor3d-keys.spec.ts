import { expect } from '@playwright/test'
import { test } from './fixtures'
import { openPlanIn3D, savedItems } from './scene3d'

// The 3D view's keyboard and export: nudging, copy/paste, delete, undo, the
// handles' W/E/R modes, and downloading a GLB.

test('nudge with the arrow keys (it stays on the floor), copy, paste, delete, undo', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects, suggestions, room } = await openPlanIn3D(page, api)

  // Add the first living-room suggestion; it's selected once added.
  await room.selectOption(
    (await room.locator('option', { hasText: 'Living room' }).getAttribute('value'))!,
  )
  const add = suggestions.getByRole('button', { name: /^Add / }).first()
  const name = ((await add.getAttribute('aria-label')) ?? '').replace(/^Add /, '')
  await add.click()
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

test('export the scene as a named GLB file', async ({ page, api, user: _user }) => {
  await openPlanIn3D(page, api)

  await page.getByRole('button', { name: 'Export as GLB' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export Scene as GLB' })
  await dialog.getByLabel(/File name/).fill('my-flat')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export' }).click()
  expect((await download).suggestedFilename()).toBe('my-flat.glb')
  await expect(dialog).toBeHidden()
})
