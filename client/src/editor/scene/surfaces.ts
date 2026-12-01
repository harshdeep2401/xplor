// The surfaces of walls and floors in the 3D view (P2.3): which texture set
// each scene-v1 material id (from @xplor/home SURFACE_MATERIALS) gets, its tint
// and the real size of one texture tile, plus the geometry helpers that make
// textures keep their real size (UVs in metres) and give a wall's outside face
// its own material. Textures: public/textures/ (KTX2, LICENSES.md), encoded by
// scripts/encode-textures.mjs.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SURFACE_MATERIALS, surfaceSet } from '@xplor/home'

export type TextureMap = 'color' | 'normal' | 'roughness'

export interface SurfaceSpec {
  // Folder under public/textures/.
  set: string
  maps: TextureMap[]
  // Multiplies the colour map (or is the colour, without one).
  color: string
  // Metres one texture tile covers.
  tileM: number
  normalScale: number
  roughness: number
}

// Interior wall paint: the default wall's plaster in another colour.
function paint(color: string): SurfaceSpec {
  return {
    set: 'paint-wall',
    maps: ['normal', 'roughness'],
    color,
    tileM: 1.5,
    normalScale: 0.35,
    roughness: 1,
  }
}

export const SURFACES: Record<string, SurfaceSpec> = {
  [SURFACE_MATERIALS.wall]: paint('#f1ede6'),
  [SURFACE_MATERIALS.wallExterior]: {
    set: 'render-exterior',
    maps: ['color', 'normal', 'roughness'],
    color: '#ece8e0',
    tileM: 2,
    normalScale: 0.8,
    roughness: 1,
  },
  [SURFACE_MATERIALS.floorWood]: {
    set: 'oak-floor',
    maps: ['color', 'normal', 'roughness'],
    color: '#ffffff',
    tileM: 1.8,
    normalScale: 0.6,
    roughness: 1,
  },
  [SURFACE_MATERIALS.floorTile]: {
    set: 'tile-floor',
    maps: ['color', 'normal', 'roughness'],
    color: '#e2e2de',
    tileM: 1,
    normalScale: 0.6,
    roughness: 1,
  },
  // The styles' material sets (P5.4): the same plaster in each style's paint
  // colour, and each style's wood floor.
  [surfaceSet('modern').wall]: paint('#ebecea'),
  [surfaceSet('scandinavian').wall]: paint('#f6f4ef'),
  [surfaceSet('classic').wall]: paint('#e2d6c1'),
  [surfaceSet('modern').floorWood]: {
    set: 'smoked-oak-floor',
    maps: ['color', 'normal', 'roughness'],
    color: '#ffffff',
    tileM: 2,
    normalScale: 0.6,
    roughness: 1,
  },
  [surfaceSet('scandinavian').floorWood]: {
    set: 'ash-floor',
    maps: ['color', 'normal', 'roughness'],
    color: '#ffffff',
    tileM: 1.3,
    normalScale: 0.6,
    roughness: 1,
  },
  [surfaceSet('classic').floorWood]: {
    set: 'herringbone-floor',
    maps: ['color', 'normal', 'roughness'],
    color: '#ffffff',
    tileM: 1.6,
    normalScale: 0.6,
    roughness: 1,
  },
}

// Plain (untextured) materials of the parts the 3D view adds itself: door and
// window frames, glass, handles (editor/scene/fixtures) and ceilings.
export interface FixtureSpec {
  color: string
  roughness: number
  metalness?: number
  // Glass shows daylight: an opaque pane that glows softly (the editor's dark
  // background behind real transparent glass would look like night). Ceilings
  // and white paint glow faintly too: light bounced off the floor and walls,
  // which this renderer doesn't compute (without it a ceiling is near black).
  emissive?: string
  emissiveIntensity?: number
}

export const FIXTURE_MATERIALS = {
  paint: 'fixture-paint',
  metal: 'fixture-metal',
  glass: 'fixture-glass',
  ceiling: 'ceiling',
} as const

export const FIXTURES: Record<string, FixtureSpec> = {
  [FIXTURE_MATERIALS.paint]: {
    color: '#f4f2ee',
    roughness: 0.45,
    emissive: '#f4f2ee',
    emissiveIntensity: 0.12,
  },
  [FIXTURE_MATERIALS.metal]: { color: '#c9c9c9', roughness: 0.3, metalness: 1 },
  [FIXTURE_MATERIALS.glass]: {
    color: '#dce9f5',
    roughness: 0.05,
    emissive: '#cfe1f2',
    emissiveIntensity: 0.8,
  },
  [FIXTURE_MATERIALS.ceiling]: {
    color: '#f7f6f3',
    roughness: 0.95,
    emissive: '#f7f6f3',
    emissiveIntensity: 0.25,
  },
}

export const textureUrl = (set: string, map: TextureMap, base = '/'): string =>
  `${base}textures/${set}/${map}.ktx2`

// Faces of a BoxGeometry in three's order (its groups 0..5).
const FACE_AXES = ['+x', '-x', '+y', '-y', '+z', '-z'] as const

// Replace a box's UVs (0..1 per face) with coordinates in metres, so a texture
// repeated every `tileM` metres keeps its real size whatever the box's size.
// `offset` is where the box sits in the frame the UVs should run in (a wall
// piece's place along its wall), so neighbouring pieces line up.
export function metreUvs(geometry: THREE.BufferGeometry, offset: THREE.Vector3Like): void {
  const pos = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + offset.x
    const y = pos.getY(i) + offset.y
    const z = pos.getZ(i) + offset.z
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    // Faces across x (wall ends, reveals) run along z; tops along x and z;
    // the big faces along x and up.
    const [u, v] = nx > 0.5 ? [z, y] : ny > 0.5 ? [x, z] : [x, y]
    uv[i * 2] = u
    uv[i * 2 + 1] = v
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

// Split a box into its outside face (+z = 'left' of its wall, -z = 'right')
// and everything else, as two geometries over the same vertices, so the
// outside face can get its own material once a wall's pieces are merged
// (mergeWallParts).
export function outsideFaceParts(
  geometry: THREE.BufferGeometry,
  side: 'left' | 'right',
): { inside: THREE.BufferGeometry; outside: THREE.BufferGeometry | null } {
  const index = geometry.getIndex()
  if (!index || geometry.groups.length !== FACE_AXES.length)
    return { inside: geometry, outside: null }
  const outsideFace = FACE_AXES.indexOf(side === 'left' ? '+z' : '-z')
  const inner: number[] = []
  const outer: number[] = []
  geometry.groups.forEach((g, face) => {
    const target = face === outsideFace ? outer : inner
    for (let i = g.start; i < g.start + g.count; i++) target.push(index.getX(i))
  })
  const inside = geometry.clone()
  inside.setIndex(inner)
  inside.clearGroups()
  const outside = geometry.clone()
  outside.setIndex(outer)
  outside.clearGroups()
  return { inside, outside }
}

// One wall's pieces (already placed in the wall's frame) as ONE geometry: the
// inside surfaces first (material 0), then the outside faces (material 1) if
// any. One draw call per material in every pass, instead of one per piece.
export function mergeWallParts(
  inside: THREE.BufferGeometry[],
  outside: THREE.BufferGeometry[] = [],
): THREE.BufferGeometry {
  const merge = (parts: THREE.BufferGeometry[]) => {
    const merged = parts.length === 1 ? parts[0].clone() : mergeGeometries(parts)
    if (!merged) throw new Error('Wall pieces could not be merged.')
    return merged
  }
  const result = outside.length
    ? mergeGeometries([merge(inside), merge(outside)], true)
    : merge(inside)
  if (!result) throw new Error('Wall pieces could not be merged.')
  // One material: no groups (a box's six face groups would mean six draws).
  if (!outside.length) result.clearGroups()
  return result
}
