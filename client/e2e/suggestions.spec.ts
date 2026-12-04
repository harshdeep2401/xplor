// Suggested furniture sets (P6.3): a room's group comes first in the
// Suggestions panel, in the 2D view as well as in 3D; "Add all" adds every
// piece with one command, so ONE undo takes the whole set back. What was saved
// is checked through the API (metres).
import { expect, type Page } from '@playwright/test'
import { describeLevel } from '@xplor/home'
import { test, type Api } from './fixtures'
import { waitForSave } from './plan2d'
import { openPlanIn3D, savedItems } from './scene3d'

// Pick a room (by its type's name) in the panel, once the suggestions are in.
async function pickRoom(page: Page, name: string) {
  const panel = page.getByRole('region', { name: 'Suggestions' })
  const room = panel.getByRole('combobox', { name: 'Room' })
  const option = room.locator('option', { hasText: name })
  await expect(option).toHaveCount(1)
  await room.selectOption((await option.getAttribute('value'))!)
  return panel
}

// The saved items, polled until autosave has written `count` of them.
async function savedCount(api: Api, projectId: string, count: number) {
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBe(count)
  return savedItems(api, projectId)
}

test('2D: the bedroom set is added with one click and taken back with one undo', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await api.createProject({ name: 'Sets in 2D' })
  await api.savePlan(projectId) // living room x 0..5, bedroom x 5..8.6 (y 0..4)
  await page.goto(`/editor/${projectId}`)
  await expect(page.locator('.save-status')).toHaveText('Saved')
  await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible()

  const panel = await pickRoom(page, 'Bedroom')
  const sets = panel.getByRole('list', { name: 'Furniture sets' })
  const card = sets.getByRole('listitem', { name: 'Bedroom set' })
  await expect(card).toContainText(/Bed, 2 nightstands/)
  // The single pieces stay below the set, addable one by one.
  await expect(panel.getByRole('list', { name: 'Single pieces' })).toBeVisible()

  await card.getByRole('button', { name: 'Add all: Bedroom set' }).click()
  await waitForSave(page)
  // Bed, 2 nightstands, 2 lamps and a wardrobe: all in the bedroom, no conflict.
  const items = await savedCount(api, projectId, 6)
  for (const item of items) expect(item.position.x).toBeGreaterThan(5)
  expect(describeLevel(await api.level(projectId)).conflicts).toEqual([])
  // The set is in: the panel no longer offers it.
  await expect(card).toHaveCount(0)

  // One undo takes the whole set back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await savedCount(api, projectId, 0)

  expect(consoleErrors).toEqual([])
})

test('3D: the living set is added with one click and taken back with one undo', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects } = await openPlanIn3D(page, api)
  const panel = await pickRoom(page, 'Living room')
  const card = panel.getByRole('listitem', { name: 'Living set' })
  await card.getByRole('button', { name: 'Add all: Living set' }).click()

  // Sofa, coffee table, TV stand, TV, rug and floor lamp, as far as they fit:
  // one command, so they are saved together.
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBeGreaterThanOrEqual(4)
  const items = await savedItems(api, projectId)
  for (const item of items) expect(item.position.x).toBeLessThan(5)
  expect(describeLevel(await api.level(projectId)).conflicts).toEqual([])
  await expect(objects.getByRole('button', { name: items[0].name })).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await savedCount(api, projectId, 0)

  expect(consoleErrors).toEqual([])
})
