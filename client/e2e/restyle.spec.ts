// Restyle (P5.5): swap the whole project's or one room's furniture for pieces
// of a style, as one undo step; pieces with no match or no room stay and are
// reported. The e2e catalog is the Kenney kit only ('simple'), so no piece can
// be swapped here: this checks the whole path (the server's plan, the rules,
// the report, the style set, one undo) with every piece kept. The swaps
// themselves are covered by server/services/restyle.test.ts; a real swap gets
// an e2e check once the realistic items are seeded (P5.6).
import { expect } from '@playwright/test'
import { test } from './fixtures'
import { openRealismScene } from './scene3d'

test('restyle the whole project in 3D, undo it, then one room in 2D', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await openRealismScene(page, api)
  // The scene's pieces have no catalogId: they are known by their model file.
  const before = await api.home(projectId)

  const where = page.getByRole('combobox', { name: 'Restyle where' })
  const to = page.getByRole('combobox', { name: 'Restyle to' })
  await expect(where).toHaveValue('')
  await expect(to).toHaveValue('modern')

  // Whole project to Modern: every piece is kept (no modern piece seeded) and
  // said why; the project takes the style.
  const restyle = page.getByRole('button', { name: 'Restyle', exact: true })
  await restyle.click()
  const report = page.getByRole('status').filter({ hasText: 'kept' })
  await expect(report).toHaveText(/^\d+ pieces kept: loungeSofa \(no modern sofa\), .+\.$/)
  await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue('modern')
  await expect.poll(async () => (await api.home(projectId)).style).toBe('modern')
  const after = await api.home(projectId)
  expect(after.levels[0].items).toEqual(before.levels[0].items)

  // One undo step takes it all back.
  await restyle.blur()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue('')
  await expect.poll(async () => (await api.home(projectId)).style).toBeUndefined()

  // In 2D, one room to Simple: its pieces already are; the project style stays.
  await page.getByRole('button', { name: '2D', exact: true }).click()
  const furniture = page.getByRole('region', { name: 'Furniture' })
  await furniture.getByRole('combobox', { name: 'Restyle where' }).selectOption({ index: 1 })
  await furniture.getByRole('combobox', { name: 'Restyle to' }).selectOption('simple')
  await furniture.getByRole('button', { name: 'Restyle', exact: true }).click()
  await expect(furniture.getByRole('status')).toHaveText('Every piece is already simple.')
  await expect(furniture.getByRole('combobox', { name: 'Project style' })).toHaveValue('')

  expect(consoleErrors).toEqual([])
})
