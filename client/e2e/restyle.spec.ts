// Restyle (P5.5): swap the whole project's or one room's furniture for pieces
// of a style, as one undo step; pieces with no match or no room stay and are
// reported. Since P5.6 the e2e database holds the realistic catalog too (files
// on the public R2 bucket), so pieces really swap here and their models load in
// the browser from R2, through the editor's Draco / KTX2 loader.
import { expect } from '@playwright/test'
import { test } from './fixtures'
import { canvasShot, lookFrom, openRealismScene } from './scene3d'

test('restyle the whole project in 3D, undo it, then one room in 2D', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await openRealismScene(page, api)
  // The scene's pieces have no catalogId: they are known by their model file.
  const before = await api.home(projectId)
  const sources = (items: { source: string }[]) => items.map((i) => i.source)

  const where = page.getByRole('combobox', { name: 'Restyle where' })
  const to = page.getByRole('combobox', { name: 'Restyle to' })
  await expect(where).toHaveValue('')
  await expect(to).toHaveValue('modern')

  // Whole project to Modern: pieces swap for modern ones from the realistic
  // catalog (models on R2); the project takes the style.
  const models = new Set<string>()
  page.on('response', (r) => {
    if (r.url().endsWith('.glb') && r.url().startsWith('https://')) models.add(r.url())
  })
  const restyle = page.getByRole('button', { name: 'Restyle', exact: true })
  await restyle.click()
  const report = page.getByRole('status').filter({ hasText: /^Restyled \d+ piece/ })
  await expect(report).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue('modern')
  await expect.poll(async () => (await api.home(projectId)).style).toBe('modern')
  const after = await api.home(projectId)
  const swapped = after.levels[0].items.filter((i) =>
    /^https:\/\/.+\/catalog\/models\//.test(i.source),
  )
  expect(swapped.length).toBeGreaterThan(0)
  // Same pieces (ids), some with a new model.
  expect(after.levels[0].items.map((i) => i.id).sort()).toEqual(
    before.levels[0].items.map((i) => i.id).sort(),
  )

  // The new models load in the browser and the scene draws them.
  await page.evaluate(() => window.__xplor3d!.whenReady())
  expect(models.size).toBeGreaterThan(0)
  await lookFrom(page, 'living')
  await test.info().attach('restyled-modern-living.png', {
    body: await canvasShot(page),
    contentType: 'image/png',
  })

  // One undo step takes it all back.
  await restyle.blur()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue('')
  await expect.poll(async () => (await api.home(projectId)).style).toBeUndefined()
  await expect
    .poll(async () => sources((await api.home(projectId)).levels[0].items))
    .toEqual(sources(before.levels[0].items))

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
