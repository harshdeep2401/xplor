// GENERATED from contracts/canvas-v2.schema.json by `npm run contracts:types`
// (server). Do not edit: change the schema and regenerate.

/**
 * Structured 2D floor-plan input (the deterministic Path A source of truth). Plan coordinates are in canvas pixels; `scale.pixelsPerMetre` converts them to real-world metres. Vertical dimensions (wall/opening height, sill) have no pixel analogue and are given directly in metres. Doors and windows are PARAMETRIC: attached to a wall by id and positioned by a normalized offset along it, never by free x/y. The 2D editor emits this shape and new projects start as an empty canvas-v2; older projects may still hold the legacy flat `{elements:[]}` (canvas-v1, see contracts/README.md), which the converter migrates to this shape on read.
 */
export interface CanvasV2 {
  /**
   * Contract version tag. A breaking change bumps this; the schema is never mutated in place.
   */
  version: 'canvas-v2'
  /**
   * Maps canvas pixels to real-world metres. The single source of truth for how large the drawing is.
   */
  scale: {
    /**
     * How many canvas pixels represent one metre. e.g. 50 => a 300px wall is 6 m long.
     */
    pixelsPerMetre: number
  }
  /**
   * Default extrusion height for all walls, in metres. Per-wall override may be added in a later contract version.
   */
  wallHeight: number
  /**
   * Wall segments. Straight by default; a non-zero `curvature` makes the segment a quadratic Bezier bulge.
   */
  walls: Wall[]
  /**
   * Doors and windows, each attached to a wall and positioned parametrically along it.
   */
  openings?: Opening[]
  /**
   * Free-floating text annotations. Non-structural; ignored by the geometry converter.
   */
  labels?: Label[]
}
/**
 * This interface was referenced by `CanvasV2`'s JSON-Schema
 * via the `definition` "wall".
 */
export interface Wall {
  id: string
  start: Point
  end: Point
  /**
   * Wall thickness in canvas pixels (converted to metres via scale.pixelsPerMetre).
   */
  thickness: number
  /**
   * Perpendicular bulge of the quadratic Bezier control point, in pixels. 0 (or absent) = straight segment.
   */
  curvature?: number
}
/**
 * A point in canvas pixels (origin top-left, +y downward, matching the 2D editor).
 *
 * This interface was referenced by `CanvasV2`'s JSON-Schema
 * via the `definition` "point".
 */
export interface Point {
  x: number
  y: number
}
/**
 * A door or window cut into a wall.
 *
 * This interface was referenced by `CanvasV2`'s JSON-Schema
 * via the `definition` "opening".
 */
export interface Opening {
  id: string
  /**
   * Discriminates a door (sill at floor) from a window (raised sill).
   */
  type: 'door' | 'window'
  /**
   * Id of the wall this opening is cut into. Must reference an existing wall.
   */
  wallId: string
  /**
   * Parametric position of the opening's CENTRE along the wall: 0 = start, 1 = end.
   */
  offset: number
  /**
   * Opening width measured along the wall, in canvas pixels (converted via scale).
   */
  width: number
  /**
   * Vertical height of the opening, in metres.
   */
  height: number
  /**
   * Height of the opening's bottom edge above the floor, in metres. Typically 0 for doors, >0 for windows.
   */
  sillHeight?: number
}
/**
 * This interface was referenced by `CanvasV2`'s JSON-Schema
 * via the `definition` "label".
 */
export interface Label {
  id: string
  position: Point
  text: string
  /**
   * Font size in canvas pixels.
   */
  fontSize?: number
}
