// Helpers for driving the 3D view. It renders with WebGL, so the tests act
// through the panels around it (object list, suggestions, library) and check
// what was saved.
import { expect, type Page } from '@playwright/test'
import type { Style } from '@xplor/home'
import type { Api } from './fixtures'
import { cameraPresets, realismScene, type CameraPreset } from './realismScene'
import type { CameraView } from '../src/editor/scene/probe'

export async function openPlanIn3D(page: Page, api: Api) {
  const projectId = await api.createProject({ name: 'Two rooms' })
  await api.savePlan(projectId)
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

// The furniture library lists every style (a new project's library starts on
// its default style, P5.6): for tests that pick a Kenney piece by name.
export async function showAllStyles(scope: Page | ReturnType<Page['getByRole']>) {
  const all = scope
    .getByRole('group', { name: 'Style filter' })
    .getByRole('button', { name: 'All' })
  await all.click()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
}

// The furniture as saved in the home document.
export const savedItems = async (api: Api, projectId: string) => (await api.level(projectId)).items

// The fixed realism scene (e2e/realismScene.ts) in the 3D view, with the test
// hook (VITE_E2E) ready: every model loaded and a few frames drawn.
export async function openRealismScene(page: Page, api: Api, style?: Style) {
  const projectId = await api.createProject({ name: 'Realism scene' })
  // No style unless asked: the look baselines are the unstyled surfaces (a new
  // project starts in the default style since P5.6).
  await api.editDocument(projectId, ({ style: _default, ...doc }) => ({
    ...doc,
    levels: [{ ...doc.levels[0], ...realismScene }],
    ...(style ? { style } : {}),
  }))
  await api.setView(projectId, '3d')
  await page.goto(`/editor/${projectId}`)
  await expect(page.locator('canvas')).toBeVisible()
  await page.waitForFunction(() => window.__xplor3d !== undefined)
  await page.evaluate(() => window.__xplor3d!.whenReady())
  return projectId
}

// Put the camera at a preset and wait until that view has drawn.
export async function lookFrom(page: Page, preset: CameraPreset) {
  await page.evaluate(
    (view) => {
      window.__xplor3d!.setCamera(view)
      return window.__xplor3d!.whenReady(5)
    },
    cameraPresets[preset] as unknown as CameraView,
  )
}

// The 3D canvas only: the hints and buttons drawn over it are hidden.
export const canvasShot = (page: Page) =>
  page.locator('[data-testid="scene-3d"] canvas').screenshot({
    animations: 'disabled',
    style: '[data-testid="scene-3d"] > :not(:has(canvas)) { visibility: hidden !important; }',
  })
