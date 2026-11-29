import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures'

// A 1 × 1 px PNG: the fake AI service ignores the pixels.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  'base64',
)

test('lists the projects and opens one', async ({ page, api, user }) => {
  void user
  await api.createProject({ name: 'Flat A', type: '2d' })
  await api.createProject({ name: 'Loft B', type: '3d' })

  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Recent Works' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Flat A' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Loft B' })).toBeVisible()

  await page.getByRole('heading', { name: 'Flat A' }).click()
  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  // A 2D project opens in the plan view.
  await expect(page.getByRole('button', { name: '2D', pressed: true })).toBeVisible()
})

test('shows the empty state for a new account', async ({ page, user }) => {
  void user
  await page.goto('/dashboard')
  await expect(page.getByText('No projects yet')).toBeVisible()
})

test('creates a 2D project', async ({ page, user, api }) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Create New 2D Project' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Project name').fill('Drawn from the dashboard')
  await dialog.getByRole('button', { name: 'Create Project' }).click()

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  const id = page.url().split('/').pop()!
  expect((await api.level(id)).walls).toEqual([])
})

test('creates a 3D project sized from the dialog; it opens in 3D', async ({ page, user, api }) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Create New 3D Project' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Project name').fill('Room in 3D')
  await dialog.getByLabel('Room width (m)').fill('6')
  await dialog.getByLabel('Room length (m)').fill('5')
  await dialog.getByRole('button', { name: 'Create Project' }).click()

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  await expect(page.getByRole('button', { name: '3D', pressed: true })).toBeVisible()
  await expect(page.getByText('6 × 5 × 2.7 m')).toBeVisible()
  const id = page.url().split('/').pop()!
  expect((await api.level(id)).area).toEqual({ width: 6, length: 5 })
})

test('imports a floor plan: the detected walls land in the 2D editor', async ({
  page,
  user,
  api,
}) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Import Floor Plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Project name').fill('Scanned plan')
  await expect(dialog.getByRole('button', { name: 'Import' })).toBeDisabled()
  await dialog.getByLabel('Floor plan').setInputFiles({
    name: 'plan.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await dialog.getByRole('button', { name: 'Import' }).click()

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  const id = page.url().split('/').pop()!
  await expect(page.locator('.save-status')).toHaveText('Saved')
  const level = await api.level(id)
  expect(level.walls).toHaveLength(4)
  expect(level.openings).toHaveLength(1)
})

test('shows the detection progress while a slow plan is processed', async ({ page, user, api }) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Import Floor Plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Floor plan').setInputFiles({
    name: 'slow-plan.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await dialog.getByRole('button', { name: 'Import' }).click()

  // The request has returned, the editor has not opened: the job is running.
  await expect(dialog.getByRole('progressbar')).toBeVisible()
  await expect(dialog.getByText('Detecting walls…')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  const id = page.url().split('/').pop()!
  await expect(page.locator('.save-status')).toHaveText('Saved')
  expect((await api.level(id)).walls).toHaveLength(4)
})

test('a plan with no detectable walls still opens the editor, and says why', async ({
  page,
  user,
}) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Import Floor Plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Floor plan').setInputFiles({
    name: 'blank.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await dialog.getByRole('button', { name: 'Import' }).click()

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  await expect(page.getByText('No walls found in this image')).toBeVisible()
})

test('rejects a file that is not an image and leaves no project behind', async ({ page, user }) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Import Floor Plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Floor plan').setInputFiles({
    name: 'notes.png',
    mimeType: 'image/png',
    buffer: Buffer.from('this is not a png'),
  })
  await dialog.getByRole('button', { name: 'Import' }).click()

  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.reload()
  await expect(page.getByText('No projects yet')).toBeVisible()
})

// A CAD plan: an 8 x 5 m flat in mm, walls drawn as two faces, a door and a
// window block, two room names (written by server/services/dxf/testing.ts,
// toDxf(twoRoomFlat())).
const DXF = readFileSync(new URL('./two-room-flat.dxf', import.meta.url))

test('imports a CAD plan: pick the layers, the exact plan lands in the 2D editor', async ({
  page,
  user,
  api,
}) => {
  void user
  await page.goto('/dashboard')
  await page.getByRole('heading', { name: 'Import Floor Plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Project name').fill('CAD flat')
  await dialog.getByLabel('Floor plan').setInputFiles({
    name: 'flat.dxf',
    mimeType: 'application/octet-stream',
    buffer: DXF,
  })
  await dialog.getByRole('button', { name: 'Next' }).click()

  const layers = page.getByRole('dialog', { name: 'Import CAD Plan' })
  await expect(layers.getByLabel('Use of layer A-WALL')).toHaveValue('walls')
  await expect(layers.getByLabel('Use of layer A-DOOR')).toHaveValue('doors')
  await expect(layers.getByLabel('Use of layer A-GLAZ')).toHaveValue('windows')
  await expect(layers.getByLabel('Use of layer A-FURN')).toHaveValue('ignore')
  await expect(layers.getByLabel('Drawing units')).toHaveValue('mm')
  await expect(layers.getByText(/the plan is 8\.0 × 5\.0 m/)).toBeVisible()
  await layers.getByRole('button', { name: 'Import' }).click()

  await expect(page).toHaveURL(/\/editor\/[\w-]+$/)
  await expect(page.getByText(/from your CAD drawing, at its real scale/)).toBeVisible()
  const id = page.url().split('/').pop()!
  const level = await api.level(id)
  expect([...new Set(level.walls.map((w) => w.thickness))].sort()).toEqual([0.1, 0.25])
  expect(level.openings.map((o) => o.type).sort()).toEqual(['door', 'window'])
  expect(level.labels.map((l) => l.text).sort()).toEqual(['Bed room', 'Living Room'])
})
