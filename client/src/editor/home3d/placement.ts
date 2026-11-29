// Where new things go in the 3D view, and how a three.js object's transform
// maps to the home document's terms (F9, docs/plans/f9-home-document-design.md).
// Plan (x, y) is world (x, z); world y is the level's elevation plus the
// item's own. Pure: no React, no rendering.
import {
  applyHomeCommand,
  type EditingArea,
  type HomeCommand,
  type HomeV1,
  type Item,
  type Light,
  type Placement,
  type Point,
  type Size3,
  type Vec3,
} from '@xplor/home'
import { newId } from '../plan2d/plan2d'

// A new light hangs this high (metres above the floor).
export const NEW_LIGHT_ELEVATION_M = 1.2
export const NEW_LIGHT_COLOR = '#fff2cc'
export const NEW_LIGHT_INTENSITY = 3
// Free spots are looked for in rings this far apart, this many rings out.
const RING_STEP_M = 0.25
const RINGS = 16
// Default spots sit this far apart, and this far in from the area's edge.
const SPOT_STEP_M = 0.8
const EDGE_M = 0.5

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (n: number) => Math.round(n * 1e6) / 1e6

// The n-th spot on a 4-wide grid near the middle of the area (so repeated
// adds don't stack), kept 0.5 m in from its edges.
export function defaultSpot(n: number, area: EditingArea): Point {
  const { centre, width, length } = area
  return {
    x: clamp(
      centre.x + (n % 4) * SPOT_STEP_M - 1.2,
      centre.x - width / 2 + EDGE_M,
      centre.x + width / 2 - EDGE_M,
    ),
    y: clamp(
      centre.y + Math.floor(n / 4) * SPOT_STEP_M - 1.2,
      centre.y - length / 2 + EDGE_M,
      centre.y + length / 2 - EDGE_M,
    ),
  }
}

// A point kept inside the area.
export function clampToArea(p: Point, area: EditingArea): Point {
  const { centre, width, length } = area
  return {
    x: clamp(p.x, centre.x - width / 2, centre.x + width / 2),
    y: clamp(p.y, centre.y - length / 2, centre.y + length / 2),
  }
}

// The free spot nearest `at` where the document accepts `place(spot)` (not in
// a wall, not overlapping furniture): `at` itself, else rings around it 0.25 m
// apart, out to 4 m. Null when there's no free spot that close.
export function freeSpotNear(
  doc: HomeV1,
  at: Point,
  place: (spot: Point) => HomeCommand,
): HomeCommand | null {
  const fits = (spot: Point) => {
    const command = place(spot)
    return applyHomeCommand(doc, command).ok ? command : null
  }
  const here = fits(at)
  if (here) return here
  for (let ring = 1; ring <= RINGS; ring++) {
    const r = ring * RING_STEP_M
    const steps = 8 * ring
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps
      const found = fits({ x: round(at.x + r * Math.cos(a)), y: round(at.y + r * Math.sin(a)) })
      if (found) return found
    }
  }
  return null
}

export interface NewModel {
  source: string
  name: string
  catalogId?: string
  baseSize: Size3
}

const ONE: Size3 = { x: 1, y: 1, z: 1 }
const ZERO: Vec3 = { x: 0, y: 0, z: 0 }

export function modelItem(model: NewModel, at: Placement, rotationY = 0): Item {
  return {
    id: newId('item'),
    name: model.name,
    kind: 'model',
    source: model.source,
    ...(model.catalogId ? { catalogId: model.catalogId } : {}),
    baseSize: model.baseSize,
    position: at,
    rotation: { ...ZERO, y: rotationY },
    scale: ONE,
  }
}

// A 1 m cube or 1 m-across sphere standing at `at`.
export function primitiveItem(shape: 'cube' | 'sphere', at: Point): Item {
  return {
    id: newId('item'),
    name: shape === 'cube' ? 'Cube' : 'Sphere',
    kind: 'primitive',
    source: shape,
    baseSize: ONE,
    position: { ...at, elevation: 0 },
    rotation: ZERO,
    scale: ONE,
  }
}

export function newLight(at: Point): Light {
  return {
    id: newId('light'),
    type: 'point',
    position: { ...at, elevation: NEW_LIGHT_ELEVATION_M },
    color: NEW_LIGHT_COLOR,
    intensity: NEW_LIGHT_INTENSITY,
  }
}

// --- transforms ----------------------------------------------------------------

interface Transformable {
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }
  rotation: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }
  scale: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }
}

// The smallest scale the 3D handles may leave (a flipped or flat item isn't one).
export const MIN_SCALE = 0.05

// Write an item's (or a light's) place in the document onto its 3D object.
export function writeTransform(
  obj: Transformable,
  thing: Pick<Item, 'position'> & Partial<Pick<Item, 'rotation' | 'scale'>>,
  levelElevation: number,
): void {
  const p = thing.position
  obj.position.set(p.x, levelElevation + p.elevation, p.y)
  if (thing.rotation) obj.rotation.set(thing.rotation.x, thing.rotation.y, thing.rotation.z)
  if (thing.scale) obj.scale.set(thing.scale.x, thing.scale.y, thing.scale.z)
}

export const placementOf = (obj: Transformable, levelElevation: number): Placement => ({
  x: round(obj.position.x),
  y: round(obj.position.z),
  elevation: round(obj.position.y - levelElevation),
})

// The command that makes the document match a 3D object the handles moved:
// transformItem for an item, updateLight for a light (lights only move).
export function transformCommand(
  levelId: string,
  levelElevation: number,
  kind: 'item' | 'light',
  id: string,
  obj: Transformable,
): HomeCommand {
  const position = placementOf(obj, levelElevation)
  if (kind === 'light') return { type: 'updateLight', levelId, id, patch: { position } }
  const r = obj.rotation
  const s = obj.scale
  const positive = (v: number) => Math.max(MIN_SCALE, round(Math.abs(v)))
  return {
    type: 'transformItem',
    levelId,
    id,
    position,
    rotation: { x: round(r.x), y: round(r.y), z: round(r.z) },
    scale: { x: positive(s.x), y: positive(s.y), z: positive(s.z) },
  }
}
