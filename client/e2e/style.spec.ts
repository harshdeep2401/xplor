// The project's style (P5.4): picked above the furniture library in either
// view, stored in the home document (one undo step), the library starts
// filtered to it with All one click away, and in 3D the floors and wall paint
// follow it, each project downloading only its own style's textures.
// The e2e catalog holds the Kenney kit (style 'simple') and, since P5.6, the
// realistic items (modern / Scandinavian / classic, files on R2).
import { expect, type Page } from '@playwright/test'
import { STYLES, type Style } from '@xplor/home'
import { test } from './fixtures'
import { canvasShot, lookFrom, openRealismScene } from './scene3d'

// Which surface texture folders a page downloads.
function textureSets(page: Page): Set<string> {
  const sets = new Set<string>()
  page.on('request', (r) => {
    const m = /\/textures\/([^/]+)\/\w+\.ktx2$/.exec(new URL(r.url()).pathname)
    if (m) sets.add(m[1])
  })
  return sets
}

test('pick a style in 2D: stored, undone, filters the library, carried to 3D', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await api.createProject({ name: 'Styled flat' })
  await api.savePlan(projectId)
  await page.goto(`/editor/${projectId}`)
  await expect(page.locator('.save-status')).toHaveText('Saved')

  const furniture = page.getByRole('region', { name: 'Furniture' })
  const picker = furniture.getByRole('combobox', { name: 'Project style' })
  const chip = (name: string) =>
    furniture.getByRole('group', { name: 'Style filter' }).getByRole('button', { name })

  // A new project starts in the default style (P5.6): Modern, stored; the
  // library starts on it and shows the modern pieces only (thumbnails from
  // R2), with All one click away.
  await expect(picker).toHaveValue('modern')
  expect((await api.home(projectId)).style).toBe('modern')
  await expect(chip('Modern')).toHaveAttribute('aria-pressed', 'true')
  await expect(furniture.getByRole('button', { name: 'Add Low platform bed' })).toBeVisible()
  await expect(furniture.getByRole('button', { name: 'Add Double bed' })).toHaveCount(0)
  await expect(furniture.getByText(/^\d+ more in other styles\./)).toBeVisible()

  await furniture.getByRole('button', { name: 'Show all' }).click()
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true')
  await expect(furniture.getByRole('button', { name: 'Add Double bed' })).toBeVisible()

  // No style: the library shows everything; one undo step brings Modern back,
  // saved like any edit.
  await picker.selectOption('')
  await expect.poll(async () => (await api.home(projectId)).style).toBeUndefined()
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true')
  await picker.blur()
  await page.keyboard.press('Control+z')
  await expect(picker).toHaveValue('modern')
  await expect.poll(async () => (await api.home(projectId)).style).toBe('modern')

  // Classic, then the 3D view: the same style above its library.
  await picker.selectOption('classic')
  await expect.poll(async () => (await api.home(projectId)).style).toBe('classic')
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const picker3d = page.getByRole('combobox', { name: 'Project style' })
  await expect(picker3d).toHaveValue('classic')
  await expect(
    page.getByRole('group', { name: 'Style filter' }).getByRole('button', { name: 'Classic' }),
  ).toHaveAttribute('aria-pressed', 'true')

  // Still there after a reload.
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue('classic')

  expect(consoleErrors).toEqual([])
})

test("each style's floors and wall paint in 3D, only its own textures loaded", async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const floorSet: Record<Style, string> = {
    simple: 'oak-floor',
    modern: 'smoked-oak-floor',
    scandinavian: 'ash-floor',
    classic: 'herringbone-floor',
  }

  // No style: today's surfaces (the look3d baselines), no style floor downloaded.
  let sets = textureSets(page)
  await openRealismScene(page, api)
  expect([...sets].sort()).toEqual(['oak-floor', 'paint-wall', 'render-exterior', 'tile-floor'])

  for (const style of STYLES.filter((s) => s !== 'simple')) {
    sets = textureSets(page)
    await openRealismScene(page, api, style)
    await expect(page.getByRole('combobox', { name: 'Project style' })).toHaveValue(style)
    // Its own wood floor; tiles, plaster and render are shared.
    expect([...sets].sort(), style).toEqual(
      [floorSet[style], 'paint-wall', 'render-exterior', 'tile-floor'].sort(),
    )
    await lookFrom(page, 'living')
    expect.soft(await canvasShot(page)).toMatchSnapshot(`style-${style}-living.png`, {
      maxDiffPixelRatio: 0.002,
    })
  }

  expect(consoleErrors).toEqual([])
})
