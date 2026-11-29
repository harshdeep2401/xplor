export * from './types'
export { normalizeCanvas, emptyCanvas, type CanvasDefaults } from './normalizeCanvas'
export {
  validateCanvasV2,
  validateSceneV1,
  validateDetectionV1,
  validateHomeV1,
  formatErrors,
} from './validate'
export { detectionToCanvas } from './detectionToCanvas'

export { describeRoom, roomTypeFromName, roomTypeFromShape, pointInPolygon } from './roomSemantics'
export { assignAssetRooms } from './sceneAssets'
