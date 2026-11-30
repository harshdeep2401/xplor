// How a three.js object's transform maps to the home document's terms in the
// 3D view (F9, docs/plans/f9-home-document-design.md). Plan (x, y) is world
// (x, z); world y is the level's elevation plus the item's own. Where new
// things go is editor/placing (shared with the 2D view). Pure: no React, no
// rendering.
import type { HomeCommand, Item, Placement } from '@xplor/home'

const round = (n: number) => Math.round(n * 1e6) / 1e6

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
