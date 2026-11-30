// GENERATED from contracts/scene-v1.schema.json by `npm run contracts:types`
// (server). Do not edit: change the schema and regenerate.

/**
 * Room kinds understood by furniture suggestions.
 *
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "roomType".
 */
export type RoomType =
  'living' | 'bedroom' | 'kitchen' | 'dining' | 'bathroom' | 'office' | 'hallway' | 'other'
/**
 * Hex RGB colour, e.g. "#ffffff".
 *
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "color".
 */
export type Color = string

/**
 * The canonical 3D scene: the source of truth from which GLB/VR outputs are DERIVED and regenerable. All coordinates are in metres in a right-handed Y-up world (x = right, y = up, z = depth). The floor plane is y = 0; a canvas point (px_x, px_y) maps to floor (x, z) after dividing by scale.pixelsPerMetre. Produced deterministically from canvas-v2 by the converter (walls/openings), then enriched by the 3D editor (assets, lighting, materials). Room floor polygons are optional and may be empty when not detected.
 */
export interface SceneV1 {
  /**
   * Contract version tag. Breaking changes bump this; the schema is never mutated in place.
   */
  version: 'scene-v1'
  /**
   * World unit. Fixed to metres to match the 3D editor (see client/src/editor/utils/scale.ts).
   */
  units: 'metre'
  /**
   * Extruded wall geometry — the deterministic core produced from canvas-v2 walls.
   */
  walls: Wall[]
  /**
   * Enclosed floor areas (floor/ceiling polygons). Optional; empty when room detection is not run.
   */
  rooms?: Room[]
  /**
   * Placed 3D models (furniture, fixtures) from the 3D editor.
   */
  assets?: Asset[]
  lighting?: Lighting
  /**
   * Material palette referenced by walls, rooms, and assets via materialId.
   */
  materials?: Material[]
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "wall".
 */
export interface Wall {
  id: string
  start: Vec2
  end: Vec2
  /**
   * Metres.
   */
  thickness: number
  /**
   * Metres.
   */
  height: number
  /**
   * Perpendicular bulge (metres) of the quadratic Bezier control point. 0 = straight.
   */
  curvature?: number
  /**
   * Door/window cutouts in this wall, positioned parametrically along it.
   */
  openings?: SceneOpening[]
  /**
   * Optional reference into the materials array.
   */
  materialId?: string
  /**
   * Which face looks outside (derived): walking from start to end, 'left' is the side of the normal (-dz, dx). Absent for walls inside the home.
   */
  exteriorSide?: 'left' | 'right'
  /**
   * Material of the outside face (with exteriorSide).
   */
  exteriorMaterialId?: string
}
/**
 * A point on the floor plane (metres). y is implied 0.
 *
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "vec2".
 */
export interface Vec2 {
  x: number
  z: number
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "sceneOpening".
 */
export interface SceneOpening {
  id: string
  type: 'door' | 'window'
  /**
   * Parametric position of the opening centre along the wall (0 = start, 1 = end).
   */
  center: number
  /**
   * Width along the wall, in metres.
   */
  width: number
  /**
   * Metres.
   */
  height: number
  /**
   * Bottom edge above floor, in metres.
   */
  sillHeight?: number
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "room".
 */
export interface Room {
  id: string
  /**
   * Text of the 2D label placed inside this room, if any.
   */
  name?: string
  type?: RoomType
  /**
   * Ordered boundary vertices of the floor, in metres.
   *
   * @minItems 3
   */
  floorPolygon: Vec2[]
  /**
   * Floor area in square metres (optional, derived).
   */
  area?: number
  materialId?: string
}
/**
 * A placed 3D object. The model is first fitted to baseSize with its bottom-centre at the origin, then the transform is applied, so the transform never depends on the units the model file was authored in.
 *
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "asset".
 */
export interface Asset {
  id: string
  name?: string
  /**
   * "model" loads a GLB from source; "primitive" builds a built-in shape named by source ("cube" or "sphere").
   */
  kind?: 'model' | 'primitive'
  /**
   * For a model: the GLB URL (catalog file, uploaded file, or external link). For a primitive: "cube" or "sphere".
   */
  source?: string
  /**
   * Id of the furniture catalog entry (Asset table) this model came from, if any.
   */
  catalogId?: string
  baseSize?: Vec3
  /**
   * Id of the room whose floor contains the asset's position. Set by the server on save; absent when the asset is outside every room.
   */
  roomId?: string
  transform: Transform
  materialId?: string
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "vec3".
 */
export interface Vec3 {
  x: number
  y: number
  z: number
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "transform".
 */
export interface Transform {
  position: Vec3
  rotation: Vec3
  scale: Vec3
}
/**
 * Scene lighting: a single ambient term plus discrete lights.
 *
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "lighting".
 */
export interface Lighting {
  ambient?: {
    color: Color
    intensity: number
  }
  lights?: Light[]
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "light".
 */
export interface Light {
  id: string
  type: 'directional' | 'point' | 'spot'
  color: Color
  intensity: number
  position?: Vec3
  target?: Vec3
}
/**
 * This interface was referenced by `SceneV1`'s JSON-Schema
 * via the `definition` "material".
 */
export interface Material {
  id: string
  name?: string
  color?: Color
  roughness?: number
  metalness?: number
  textureUrl?: string
}
