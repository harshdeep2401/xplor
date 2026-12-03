// Furniture placed from the 2D plan (P3.0): the same library and the same
// rules as in 3D. Each piece takes up its own box (a double bed more than a
// single bed), never lands in another piece or a wall, and a drag stops at the
// other piece's boundary. Positions are checked through the API (metres);
// where a piece is on screen comes from the Konva stage.
import { expect, type Page } from '@playwright/test'
import { describeLevel, type Level } from '@xplor/home'
import { test } from './fixtures'
import { drag, tool, waitForSave } from './plan2d'
import { showAllStyles } from './scene3d'

const distance = (level: Level, a: string, b: string) => {
  const p = level.items.find((i) => i.id === a)!.position
  const q = level.items.find((i) => i.id === b)!.position
  return Math.hypot(p.x - q.x, p.y - q.y)
}

const overlaps = (level: Level) =>
  describeLevel(level).conflicts.filter((c) => c.kind === 'itemsOverlap')

// A point on screen of a plan object drawn on the stage: `down` of the way
// from the top of its outline (a piece of furniture: its footprint, without
// its name; a label: its box). Labels are drawn over furniture, so a piece is
// pressed near its top edge, clear of a room name across its middle.
async function onScreen(page: Page, id: string, down = 0.5): Promise<[number, number]> {
  const at = await page.evaluate(
    ([nodeId, fraction]) => {
      type Rect = { x: number; y: number; width: number; height: number }
      type KonvaNode = { getClientRect: () => Rect; findOne: (s: string) => KonvaNode | null }
      type Stage = KonvaNode & { container: () => HTMLElement }
      const stage = (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0]
      const node = stage.findOne(`#${nodeId}`)
      if (!node) return null
      const r = (node.findOne('Line') ?? node).getClientRect()
      const c = stage.container().getBoundingClientRect()
      return { x: c.left + r.x + r.width / 2, y: c.top + r.y + r.height * Number(fraction) }
    },
    [id, down] as const,
  )
  if (!at) throw new Error(`${id} is not on the plan`)
  return [at.x, at.y]
}

test('place furniture from the 2D plan: each piece its own size, never overlapping', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await api.createProject({ name: 'Furnished in 2D' })
  await api.savePlan(projectId) // living room x 0..5, bedroom x 5..8.6 (y 0..4)
  await page.goto(`/editor/${projectId}`)
  await expect(page.locator('.save-status')).toHaveText('Saved')

  const furniture = page.getByRole('region', { name: 'Furniture' })
  await showAllStyles(furniture)
  await furniture.getByRole('searchbox', { name: 'Search furniture' }).fill('bed')

  // Click: a double bed, then a single bed, both asked for the middle of the
  // view, which is empty board here (the plan sits in a corner of it). They go
  // into the nearest room, the second next to the first, never into it.
  await furniture.getByRole('button', { name: 'Add Double bed' }).click()
  await expect(page.locator('.prop-row', { hasText: 'Type' })).toContainText('Furniture')
  await furniture.getByRole('button', { name: 'Add Single bed' }).click()
  await waitForSave(page)

  const items = async () => (await api.level(projectId)).items
  await expect.poll(async () => (await items()).length, { timeout: 15_000 }).toBe(2)
  let level = await api.level(projectId)
  const double = level.items.find((i) => i.name === 'Double bed')!
  const single = level.items.find((i) => i.name === 'Single bed')!
  expect(double.baseSize).toEqual({ x: 1.65, y: 0.65, z: 2.1 })
  expect(single.baseSize).toEqual({ x: 1, y: 0.65, z: 2.05 })
  expect(describeLevel(level).conflicts).toEqual([]) // in rooms, not overlapping, not in walls

  // Drag a bunk bed from the library onto the living room: it lands there.
  const bunk = furniture.getByRole('button', { name: 'Add Bunk bed' })
  const [lx, ly] = await onScreen(page, 'l1') // the "Living room" label
  const canvas = page.locator('.editor-canvas-wrapper canvas').first()
  const c = (await canvas.boundingBox())!
  await bunk.dragTo(canvas, { targetPosition: { x: lx - c.x, y: ly - c.y } })
  await waitForSave(page)
  await expect.poll(async () => (await items()).length, { timeout: 15_000 }).toBe(3)
  level = await api.level(projectId)
  const bunkBed = level.items.find((i) => i.name === 'Bunk bed')!
  expect(bunkBed.position.x).toBeLessThan(5) // in the living room (x 0..5)
  expect(describeLevel(level).conflicts).toEqual([])

  // Drag the bunk bed onto the nearest bed: it stops at that bed's boundary.
  const nearest = [double, single].sort(
    (a, b) => distance(level, bunkBed.id, a.id) - distance(level, bunkBed.id, b.id),
  )[0]
  const before = distance(level, bunkBed.id, nearest.id)
  await tool(page, 'Select')
  await drag(page, await onScreen(page, bunkBed.id, 0.1), await onScreen(page, nearest.id, 0.1))
  // Autosave runs 1.5 s after the edit: wait for the moved bed to be stored.
  await expect
    .poll(async () => distance(await api.level(projectId), bunkBed.id, nearest.id), {
      timeout: 15_000,
    })
    .toBeLessThan(before - 0.1)
  await waitForSave(page)
  level = await api.level(projectId)
  expect(overlaps(level)).toEqual([]) // it stopped at the boundary, not inside the bed

  // The same pieces in 3D, and still there after a reload.
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const objects = page.getByRole('heading', { name: 'Objects' }).locator('..')
  for (const name of ['Double bed', 'Single bed', 'Bunk bed']) {
    await expect(objects.getByRole('button', { name })).toBeVisible()
  }
  await page.reload()
  await expect(objects.getByRole('button', { name: 'Bunk bed' })).toBeVisible()

  expect(consoleErrors).toEqual([])
})
