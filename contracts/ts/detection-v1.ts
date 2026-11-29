// GENERATED from contracts/detection-v1.schema.json by `npm run contracts:types`
// (server). Do not edit: change the schema and regenerate.

/**
 * Output of floor-plan image detection (Path B): the `detection` object returned by the AI service's POST /process-floor-plan. This is the plug-and-play seam: any detector (the current OpenCV heuristic or a future trained model) emits exactly this shape, and the Node bridge maps it to canvas-v2. All coordinates are in SOURCE-IMAGE pixels (origin top-left, +y downward); no real-world scale is applied here. Mirrors `DetectionResult` in Ai-service/app/schemas.py — keep the two in lockstep.
 */
export interface DetectionV1 {
  /**
   * Straight wall segments, each as a centre line between two endpoints (not a bounding box).
   */
  walls?: Wall[]
  /**
   * Detected room regions. Informational: the converter derives rooms from the walls itself, so these are not required downstream.
   */
  rooms?: Room[]
  /**
   * Door openings. Each is snapped to the nearest wall by the bridge; one farther than OPENING_SNAP_THRESHOLD_PX (60 px) from every wall is dropped.
   */
  doors?: Opening[]
  /**
   * Window openings. Same attachment rule as doors.
   */
  windows?: Opening[]
}
/**
 * This interface was referenced by `DetectionV1`'s JSON-Schema
 * via the `definition` "wall".
 */
export interface Wall {
  /**
   * Unique within this result.
   */
  id: string
  startX: number
  startY: number
  endX: number
  endY: number
  /**
   * Wall thickness in image pixels.
   */
  thickness?: number
  /**
   * true = an exterior wall (it faces the outside of the building or is in the plan's thick group), false = interior; null or absent = the detector does not classify walls. Informational: the bridge does not use it.
   */
  exterior?: boolean | null
}
/**
 * This interface was referenced by `DetectionV1`'s JSON-Schema
 * via the `definition` "room".
 */
export interface Room {
  id: string
  /**
   * Closed polygon boundary as [x, y] pairs in image pixels (last point is not repeated).
   *
   * @minItems 3
   */
  points: [number, number][]
  /**
   * Polygon area in square image pixels.
   */
  areaPx: number
}
/**
 * A door or window. (x, y) is the CENTRE of the opening, which should lie on or near its wall's centre line.
 *
 * This interface was referenced by `DetectionV1`'s JSON-Schema
 * via the `definition` "opening".
 */
export interface Opening {
  id: string
  x: number
  y: number
  /**
   * Opening width along the wall, in image pixels. Defaults: 36 for doors, 48 for windows.
   */
  width?: number
}
/**
 * Companion envelope field (`metadata` beside `detection` in the response), not part of the detection object itself. Describes how the result was produced.
 *
 * This interface was referenced by `DetectionV1`'s JSON-Schema
 * via the `definition` "metadata".
 */
export interface Metadata {
  /**
   * Detector identifier, e.g. "opencv-heuristic" or a model name such as "yolo-v11".
   */
  method: string
  imageWidth: number
  imageHeight: number
  processingTimeMs: number
  wallCount: number
  roomCount: number
  notes?: string | null
}
