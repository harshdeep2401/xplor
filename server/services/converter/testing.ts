// For tests: a stored canvas (legacy canvas-v1 or canvas-v2) as the scene-v1 the
// 3D view and the recommender derive from it (@xplor/home), the way a project
// that predates the home document is read.
import { homeToSceneV1, legacyToHome } from '@xplor/home'
import { normalizeCanvas, type CanvasDefaults } from './normalizeCanvas'
import type { SceneV1 } from './types'

export const sceneFromCanvas = (raw: unknown, defaults: CanvasDefaults = {}): SceneV1 =>
  homeToSceneV1(legacyToHome({ canvas: normalizeCanvas(raw, defaults) }).home)
