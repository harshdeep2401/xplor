// Helpers for driving the 3D view. It renders with WebGL, so the tests act
// through the panels around it (object list, suggestions, library) and check
// what was saved.
import { expect, type Page } from '@playwright/test'
import { twoRoomCanvas, type Api } from './fixtures'

export async function openPlanIn3D(page: Page, api: Api) {
  const projectId = await api.createProject({ name: 'Two rooms' })
  await api.saveCanvas(projectId, twoRoomCanvas)
  await api.setView(projectId, '3d')
  await page.goto(`/editor/${projectId}`)
  await expect(page.getByRole('button', { name: '3D', pressed: true })).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  // The plan's rooms are known once its suggestions have loaded.
  const suggestions = page.getByRole('region', { name: 'Suggestions' })
  const room = suggestions.getByRole('combobox', { name: 'Room' })
  await expect(room.locator('option', { hasText: 'Living room' })).toHaveCount(1)
  const objects = page.getByRole('heading', { name: 'Objects' }).locator('..')
  return { projectId, objects, suggestions, room }
}

// The furniture as saved in the home document.
export const savedItems = async (api: Api, projectId: string) => (await api.level(projectId)).items
