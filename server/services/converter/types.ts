// Types the converter works with. The contract types (canvas-v2, scene-v1,
// detection-v1) are GENERATED from /contracts/*.schema.json into contracts/ts/
// (`npm run contracts:types`) and only re-exported here under converter names;
// never restate them by hand. canvas-v1 is not a contract, so it lives here.

// ---------------------------------------------------------------------------
// canvas-v1 — the legacy flat shape older projects may still hold in
// project.canvas = { elements: [...] }. Not a contract; see contracts/README.md.
// ---------------------------------------------------------------------------
export interface CanvasV1Wall {
  id: string
  type: 'wall'
  startX: number
  startY: number
  endX: number
  endY: number
  thickness: number
  curvature?: number
}
export interface CanvasV1Door {
  id: string
  type: 'door'
  x: number
  y: number
  width: number
  height: number
  rotation: number
}
export interface CanvasV1Window {
  id: string
  type: 'window'
  x: number
  y: number
  startX: number
  startY: number
  width: number
  height: number
  rotation: number
  curvature: number
  attachedWallId: string | null
}
export interface CanvasV1Label {
  id: string
  type: 'label'
  x: number
  y: number
  text: string
  fontSize: number
}
export type CanvasV1Element = CanvasV1Wall | CanvasV1Door | CanvasV1Window | CanvasV1Label
export interface CanvasV1 {
  elements?: CanvasV1Element[]
}

// ---------------------------------------------------------------------------
// canvas-v2 — contracts/canvas-v2.schema.json (pixels + scale; parametric openings)
// ---------------------------------------------------------------------------
export type {
  CanvasV2,
  Point,
  Wall as CanvasV2Wall,
  Opening as CanvasV2Opening,
  Label as CanvasV2Label,
} from '../../../contracts/ts/canvas-v2'

// ---------------------------------------------------------------------------
// detection-v1 — contracts/detection-v1.schema.json (source-image pixels).
// Output of the AI service's detector; mapped to canvas-v2 by detectionToCanvas.
// ---------------------------------------------------------------------------
export type {
  DetectionV1,
  Wall as DetectionWall,
  Room as DetectionRoom,
  Opening as DetectionOpening,
  Metadata as DetectionMetadata,
} from '../../../contracts/ts/detection-v1'

// ---------------------------------------------------------------------------
// scene-v1 — contracts/scene-v1.schema.json (metres, Y-up, floor at y=0)
// ---------------------------------------------------------------------------
export type {
  SceneV1,
  Vec2,
  Vec3,
  RoomType,
  Wall as SceneWall,
  SceneOpening,
  Room as SceneRoom,
  Transform as SceneTransform,
  Asset as SceneAsset,
  Light as SceneLight,
  Lighting as SceneLighting,
  Material as SceneMaterial,
} from '../../../contracts/ts/scene-v1'
