import { expect } from '@playwright/test'
import { test } from './fixtures'
import { drag, openEditor, tool, waitForSave } from './plan2d'

// The 2D tools beyond plain drawing: windows, measuring, calibrating the
// scale, and editing a selection (move, box select, copy/paste, nudge).

const length = (w: { start: { x: number; y: number }; end: { x: number; y: number } }) =>
  Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y)

test('a window on a wall, a measurement, and calibrating the scale', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, x0, x1, y0, y1 } = await openEditor(page, api)
  const w = x1 - x0

  await tool(page, 'Wall')
  await drag(page, [x0, y0], [x1, y0])
  await waitForSave(page)

  // A window dragged along the wall is stored as an opening in it.
  await tool(page, 'Window')
  await drag(page, [x0 + w * 0.25, y0 + 2], [x0 + w * 0.6, y0 + 2])
  await waitForSave(page)
  await expect
    .poll(async () => (await api.level(projectId)).openings)
    .toEqual([expect.objectContaining({ type: 'window' })])

  // Measuring shows a distance in metres and saves nothing.
  await tool(page, 'Measure')
  await expect(page.getByRole('heading', { name: 'Measure' })).toBeVisible()
  await drag(page, [x0, y1], [x1, y1])
  await expect(page.locator('.prop-row', { hasText: 'Distance' })).toContainText(/\d+\.\d\d m/)

  // Calibrate: drag along the wall, say it's 4 m, apply.
  await tool(page, 'Calibrate')
  await drag(page, [x0 + 3, y0], [x1 - 3, y0])
  await page.getByLabel('Real length (m)').fill('4')
  await page.getByRole('button', { name: 'Apply scale' }).click()
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await waitForSave(page)

  // The plan was resized so the dragged length (the wall, its ends snapped) is 4 m.
  await expect
    .poll(async () => Math.abs(length((await api.level(projectId)).walls[0]) - 4) < 0.1)
    .toBe(true)
  expect(consoleErrors).toEqual([])
})

test('move a wall, box-select, copy and paste, select all and nudge', async ({
  page,
  api,
  user: _user,
}) => {
  const { projectId, x0, x1, y0, y1, cx } = await openEditor(page, api)
  const walls = async () => (await api.level(projectId)).walls

  await tool(page, 'Wall')
  await drag(page, [x0, y0], [x1, y0])
  await drag(page, [x1, y0], [x1, y1])
  await waitForSave(page)
  await expect.poll(async () => (await walls()).length).toBe(2)
  const [top, side] = await walls()

  // Pressing on a wall with Select and dragging moves it, unchanged in shape.
  await tool(page, 'Select')
  await drag(page, [cx, y0], [cx, y0 + 40])
  await waitForSave(page)
  await expect
    .poll(async () => {
      const moved = (await walls()).find((w) => w.id === top.id)!
      return moved.start.y > top.start.y && moved.start.y === moved.end.y
    })
    .toBe(true)
  expect((await walls()).find((w) => w.id === side.id)).toEqual(side)

  // A box around both selects both.
  await page.keyboard.press('Escape')
  await drag(page, [x0 - 40, y0 - 60], [x1 + 40, y1 + 40])
  await expect(page.getByRole('heading', { name: 'Selection' })).toBeVisible()
  await expect(page.locator('.prop-row', { hasText: 'Selected' })).toContainText('2 items')

  // Copy + paste: two more walls.
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await waitForSave(page)
  await expect.poll(async () => (await walls()).length).toBe(4)

  // Select all, nudge right: every wall moves 5 cm.
  const before = await walls()
  const nudge = 0.05
  await page.keyboard.press('Control+a')
  await expect(page.locator('.prop-row', { hasText: 'Selected' })).toContainText('4 items')
  await page.keyboard.press('ArrowRight')
  await waitForSave(page)
  await expect
    .poll(async () => {
      const after = await walls()
      return before.every((b) => {
        const a = after.find((w) => w.id === b.id)
        return a !== undefined && Math.abs(a.start.x - b.start.x - nudge) < 0.001
      })
    })
    .toBe(true)
})

test('furniture shows on the plan: select it, turn it, move it, and it stops at a wall', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, x0, x1, y0, y1, cx, cy } = await openEditor(page, api)
  await tool(page, 'Wall')
  await drag(page, [x0, y0], [x1, y0])
  await drag(page, [x1, y0], [x1, y1])
  await drag(page, [x1, y1], [x0, y1])
  await drag(page, [x0, y1], [x0, y0])
  await expect.poll(async () => (await api.level(projectId)).walls.length).toBe(4)

  // A sofa in the middle of the room (as the 3D editor or an agent would add it).
  const walls = (await api.level(projectId)).walls
  const mid = {
    x: walls.reduce((s, w) => s + w.start.x, 0) / walls.length,
    y: walls.reduce((s, w) => s + w.start.y, 0) / walls.length,
  }
  await api.editDocument(projectId, (doc) => ({
    ...doc,
    levels: [
      {
        ...doc.levels[0],
        items: [
          {
            id: 'sofa-1',
            name: 'Sofa',
            kind: 'model',
            source: '/static/furniture/models/loungeSofa.glb',
            baseSize: { x: 1.6, y: 0.8, z: 0.9 },
            position: { x: mid.x, y: mid.y, elevation: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
          },
        ],
      },
    ],
  }))
  await page.reload()
  await expect(page.locator('.save-status')).toHaveText('Saved')
  const sofa = async () => (await api.level(projectId)).items[0]

  // Click it: its properties, in metres.
  await tool(page, 'Select')
  await page.mouse.click(cx, cy)
  await expect(page.locator('.prop-row', { hasText: 'Type' })).toContainText('Furniture')
  await expect(page.getByLabel('Name')).toHaveValue('Sofa')

  // R turns it a quarter turn.
  await page.keyboard.press('r')
  await waitForSave(page)
  await expect.poll(async () => (await sofa()).rotation.y).toBeCloseTo(Math.PI / 2)

  // Drag it right.
  await drag(page, [cx, cy], [cx + 30, cy])
  await waitForSave(page)
  await expect.poll(async () => (await sofa()).position.x).toBeGreaterThan(mid.x)

  // Drag it far up, through the top wall: it stops at the wall, never inside it.
  const before = await sofa()
  await drag(page, [cx + 30, cy], [cx + 30, y0 - 80])
  await waitForSave(page)
  const top = Math.min(...walls.map((w) => w.start.y))
  const wallFace = top + walls[0].thickness / 2
  await expect.poll(async () => (await sofa()).position.y).toBeLessThan(before.position.y)
  // Turned, the sofa is 1.6 m deep along y: its edge is at or below the wall's face.
  expect((await sofa()).position.y - 0.8).toBeGreaterThanOrEqual(wallFace - 0.011)
  expect(consoleErrors).toEqual([])
})
