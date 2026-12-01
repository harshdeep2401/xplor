// GENERATED from contracts/home-v1.schema.json by `npm run contracts:types`
// (server). Do not edit: change the schema and regenerate.

/**
 * Hex RGB colour, e.g. "#ffffff".
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "color".
 */
export type Color = string

/**
 * A project's home: the ONE document the 2D plan and the 3D scene are both views of. Holds only what a person or an agent authored; rooms, 3D geometry and issues are derived from it (@xplor/home describeHome), never stored. Everything is in METRES. Plan coordinates (x, y) lie on the floor with +y pointing down the screen, as in the 2D editor; in 3D, plan (x, y) is world (x, z) and world y is up. Doors and windows are attached to a wall by id and positioned by a normalized offset along it.
 */
export interface HomeV1 {
  /**
   * Contract version tag. A breaking change bumps this; the schema is never mutated in place.
   */
  version: 'home-v1'
  /**
   * Floors of the home, bottom first. Editors show the first level for now.
   *
   * @minItems 1
   */
  levels: Level[]
  environment?: Environment
  trace?: Trace
  /**
   * The home's furniture style (P5.4): furniture suggestions prefer it, the furniture library starts filtered to it, and floors and wall paint follow it in 3D. Absent = no style chosen (today's look, suggestions from every style). Added in place as an optional field: every earlier document stays valid.
   */
  style?: 'simple' | 'modern' | 'scandinavian' | 'classic'
}
/**
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "level".
 */
export interface Level {
  id: string
  name?: string
  /**
   * Height of this level's floor above the ground floor, in metres.
   */
  elevation: number
  /**
   * Default height of this level's walls, in metres.
   */
  wallHeight: number
  /**
   * Editing area (metres along plan x and y, centred on the origin) for a level WITHOUT walls, e.g. a 3D-only project. A level with walls takes its area from them.
   */
  area?: {
    width: number
    length: number
  }
  walls: Wall[]
  openings: Opening[]
  labels: Label[]
  items: Item[]
  lights: Light[]
}
/**
 * A wall's centre line. Straight unless curvature is non-zero (a quadratic Bezier bulge).
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "wall".
 */
export interface Wall {
  id: string
  start: Point
  end: Point
  /**
   * Metres.
   */
  thickness: number
  /**
   * Perpendicular offset of the Bezier control point from the middle of the wall, in metres. 0 or absent = straight.
   */
  curvature?: number
  /**
   * Overrides the level's wallHeight for this wall, in metres.
   */
  height?: number
}
/**
 * A point on the plan, in metres (+y down the screen; world z in 3D).
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "point".
 */
export interface Point {
  x: number
  y: number
}
/**
 * A door or window cut into a wall. Moves with its wall, and goes when the wall goes.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "opening".
 */
export interface Opening {
  id: string
  type: 'door' | 'window'
  /**
   * The wall it is cut into.
   */
  wallId: string
  /**
   * Position of the opening's centre along the wall: 0 = start, 1 = end.
   */
  offset: number
  /**
   * Along the wall, in metres.
   */
  width: number
  /**
   * Metres.
   */
  height: number
  /**
   * Bottom edge above the floor, in metres. 0 or absent for doors.
   */
  sillHeight?: number
}
/**
 * Text on the plan. A label inside a room names that room.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "label".
 */
export interface Label {
  id: string
  position: Point
  text: string
  /**
   * Text height on the plan, in metres.
   */
  fontSize?: number
}
/**
 * A placed object (furniture, fixture). The model is fitted to baseSize with its bottom-centre at the origin, then rotated, scaled and placed, so its real size is baseSize x scale whatever units the model file used.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "item".
 */
export interface Item {
  id: string
  name?: string
  /**
   * "model" loads a GLB from source; "primitive" is a built-in shape named by source.
   */
  kind: 'model' | 'primitive'
  /**
   * For a model: the GLB link (catalog, upload or external). For a primitive: "cube" or "sphere".
   */
  source: string
  /**
   * The furniture catalog entry it came from, if any.
   */
  catalogId?: string
  baseSize: Size3
  position: Placement
  rotation: Vec3
  scale: Size3
  color?: Color
  textureUrl?: string
}
/**
 * Sizes or scale factors along world x, y, z: all above zero.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "size3".
 */
export interface Size3 {
  x: number
  y: number
  z: number
}
/**
 * A plan point plus a height above the level's floor, in metres.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "placement".
 */
export interface Placement {
  x: number
  y: number
  elevation: number
}
/**
 * A 3D vector in world axes (x right, y up, z = plan y).
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "vec3".
 */
export interface Vec3 {
  x: number
  y: number
  z: number
}
/**
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "light".
 */
export interface Light {
  id: string
  type: 'point' | 'spot'
  position: Placement
  target?: Placement
  color: Color
  intensity: number
}
/**
 * Light that isn't a placed light. The sun is derived, not stored.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "environment".
 */
export interface Environment {
  ambient?: {
    color: Color
    intensity: number
  }
}
/**
 * How the 2D board's pixels map to plan metres: the board (Project.canvasWidth x canvasHeight px) and the uploaded floor-plan image (Project.floorPlanUrl, drawn 1:1 on it) lie under the plan at this scale and offset. Calibrating changes the plan's size and this scale together, so the drawing stays on its image. Only the 2D view uses it.
 *
 * This interface was referenced by `HomeV1`'s JSON-Schema
 * via the `definition` "trace".
 */
export interface Trace {
  /**
   * Board (and image) pixels per metre of plan.
   */
  pixelsPerMetre: number
  offset: Point
}
