import { expect } from '@playwright/test'
import { test } from './fixtures'
import { openPlanIn3D, savedItems, showAllStyles } from './scene3d'

test('add a suggested piece; it is saved, and still there after a reload', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects, suggestions, room } = await openPlanIn3D(page, api)

  // The living room's first suggestion is a sofa: with no project style, a
  // realistic one (P5.6), its model loaded from R2.
  const living = room.locator('option', { hasText: 'Living room' })
  await room.selectOption((await living.getAttribute('value'))!)
  const add = suggestions.getByRole('button', { name: /^Add .*sofa/i }).first()
  const sofaName = ((await add.getAttribute('aria-label')) ?? '').replace(/^Add /, '')
  await add.click()
  await expect(objects.getByRole('button', { name: sofaName })).toBeVisible()

  // Autosaved into the document, in the living room.
  await expect
    .poll(async () => (await savedItems(api, projectId)).map((i) => i.name), { timeout: 15_000 })
    .toEqual([sofaName])
  const [sofa] = await savedItems(api, projectId)
  expect(sofa.catalogId).toMatch(/^xplor-/)
  expect(sofa.source).toMatch(/^https:\/\/.+\/catalog\/models\/.+\.glb$/)
  expect(sofa.position.x).toBeLessThan(5) // the living room is x 0..5 m

  await page.reload()
  await expect(objects.getByRole('button', { name: sofaName })).toBeVisible()
  // Once added, the sofa is no longer suggested for that room.
  await expect(suggestions.getByRole('button', { name: `Add ${sofaName}` })).toHaveCount(0)

  expect(consoleErrors).toEqual([])
})

test('drag furniture from the library into the scene', async ({ page, api, user: _user }) => {
  const { projectId, objects } = await openPlanIn3D(page, api)

  await showAllStyles(page)
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('bookcase')
  const item = page.locator('[draggable="true"]', { hasText: /^Bookcase/ }).first()
  await expect(item).toBeVisible()
  await item.dragTo(page.locator('canvas'))

  await expect(objects.getByRole('button', { name: 'Bookcase' })).toBeVisible()
  await expect
    .poll(async () => (await savedItems(api, projectId)).map((i) => i.name), { timeout: 15_000 })
    .toEqual(['Bookcase'])
})

test('furniture added in 3D is on the 2D plan; one undo history for both views', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects } = await openPlanIn3D(page, api)
  await page.getByRole('button', { name: 'Add Cube' }).click()
  await expect(objects.getByRole('button', { name: 'Cube' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBe(1)

  // In 2D the plan holds the cube too: 7 walls, a door, 2 labels and the cube.
  const selected = page.locator('.prop-row', { hasText: 'Selected' })
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await expect(page.locator('.save-status')).toHaveText('Saved')
  await page.keyboard.press('Control+a')
  await expect(selected).toContainText('11 items')

  // Undo in 3D takes the cube away, in both views.
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(objects.getByRole('button', { name: 'Cube' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(objects.getByRole('button', { name: 'Cube' })).toHaveCount(0)
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await page.keyboard.press('Control+a')
  await expect(selected).toContainText('10 items')
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBe(0)

  expect(consoleErrors).toEqual([])
})
