// A level of a home as a scene-v1: the 3D view, GLB export and furniture
// suggestions read this. It is DERIVED (never stored), in scene-v1's terms:
// metres, Y-up, plan (x, y) = world (x, z). Pure and deterministic.
import type {
  Asset as SceneAsset,
  Light as SceneLight,
  Material as SceneMaterial,
  SceneV1,
  Wall as SceneWall,
} from '../../../contracts/ts/scene-v1'
import { levelRooms } from './describe'
import { wallHeightOf } from './solids'
import { SURFACE_MATERIALS, exteriorSides, floorMaterialFor, surfaceSet } from './surfaces'
import type { Style } from './styles'
import type { HomeV1 } from './types'

export const WALL_MATERIAL_ID = SURFACE_MATERIALS.wall
export const DEFAULT_AMBIENT = { color: '#ffffff', intensity: 0.6 }
export const SUN: SceneLight = {
  id: 'sun',
  type: 'directional',
  color: '#ffffff',
  intensity: 1,
  position: { x: 5, y: 10, z: 5 },
  target: { x: 0, y: 0, z: 0 },
}
// The surfaces' base colours (the 3D view adds textures by id; a GLB export or
// render without them still gets the right colours), per material id.
const SURFACE_BASE: Record<string, Omit<SceneMaterial, 'id'>> = {
  [SURFACE_MATERIALS.wall]: { name: 'Wall', color: '#f1ede6', roughness: 0.9, metalness: 0 },
  [SURFACE_MATERIALS.wallExterior]: {
    name: 'Exterior wall',
    color: '#dcd8d0',
    roughness: 0.95,
    metalness: 0,
  },
  [SURFACE_MATERIALS.floorWood]: {
    name: 'Wood floor',
    color: '#c49a6c',
    roughness: 0.6,
    metalness: 0,
  },
  [SURFACE_MATERIALS.floorTile]: {
    name: 'Tile floor',
    color: '#d6d6d3',
    roughness: 0.3,
    metalness: 0,
  },
  'wall-modern': { name: 'Wall (modern)', color: '#ebecea', roughness: 0.9, metalness: 0 },
  'wall-scandinavian': {
    name: 'Wall (Scandinavian)',
    color: '#f6f4ef',
    roughness: 0.9,
    metalness: 0,
  },
  'wall-classic': { name: 'Wall (classic)', color: '#e2d6c1', roughness: 0.9, metalness: 0 },
  'floor-wood-modern': {
    name: 'Wood floor (modern)',
    color: '#a8998a',
    roughness: 0.6,
    metalness: 0,
  },
  'floor-wood-scandinavian': {
    name: 'Wood floor (Scandinavian)',
    color: '#dcc6a4',
    roughness: 0.6,
    metalness: 0,
  },
  'floor-wood-classic': {
    name: 'Wood floor (classic)',
    color: '#7b5236',
    roughness: 0.5,
    metalness: 0,
  },
}

// The base materials of a style's surface set, in a fixed order.
export function surfaceMaterials(style?: Style): SceneMaterial[] {
  const set = surfaceSet(style)
  return [set.wall, set.wallExterior, set.floorWood, set.floorTile].map((id) => ({
    id,
    ...SURFACE_BASE[id],
  }))
}

export const itemMaterialId = (itemId: string) => `item-${itemId}`

export function homeToSceneV1(home: HomeV1, levelId = home.levels[0].id): SceneV1 {
  const level = home.levels.find((l) => l.id === levelId) ?? home.levels[0]
  const up = level.elevation
  const rooms = levelRooms(level)
  const outside = exteriorSides(level, rooms)
  const surfaces = surfaceSet(home.style)

  const walls: SceneWall[] = level.walls.map((w) => {
    const side = outside[w.id]
    const openings = level.openings
      .filter((o) => o.wallId === w.id)
      .map((o) => ({
        id: o.id,
        type: o.type,
        center: o.offset,
        width: o.width,
        height: o.height,
        sillHeight: o.sillHeight ?? 0,
      }))
    return {
      id: w.id,
      start: { x: w.start.x, z: w.start.y },
      end: { x: w.end.x, z: w.end.y },
      thickness: w.thickness,
      height: wallHeightOf(w, level),
      ...(w.curvature ? { curvature: w.curvature } : {}),
      ...(openings.length ? { openings } : {}),
      materialId: surfaces.wall,
      ...(side ? { exteriorSide: side, exteriorMaterialId: surfaces.wallExterior } : {}),
    }
  })

  const materials: SceneMaterial[] = surfaceMaterials(home.style)
  const assets: SceneAsset[] = level.items.map((i) => {
    const roomId = rooms.find((r) => r.itemIds.includes(i.id))?.id
    let materialId: string | undefined
    if (i.color || i.textureUrl) {
      materialId = itemMaterialId(i.id)
      materials.push({
        id: materialId,
        ...(i.color ? { color: i.color } : {}),
        ...(i.textureUrl ? { textureUrl: i.textureUrl } : {}),
      })
    }
    return {
      id: i.id,
      ...(i.name ? { name: i.name } : {}),
      kind: i.kind,
      source: i.source,
      ...(i.catalogId ? { catalogId: i.catalogId } : {}),
      baseSize: i.baseSize,
      ...(roomId ? { roomId } : {}),
      transform: {
        position: { x: i.position.x, y: up + i.position.elevation, z: i.position.y },
        rotation: i.rotation,
        scale: i.scale,
      },
      ...(materialId ? { materialId } : {}),
    }
  })

  const lights: SceneLight[] = [
    SUN,
    ...level.lights.map((g): SceneLight => ({
      id: g.id,
      type: g.type,
      color: g.color,
      intensity: g.intensity,
      position: { x: g.position.x, y: up + g.position.elevation, z: g.position.y },
      ...(g.target ? { target: { x: g.target.x, y: up + g.target.elevation, z: g.target.y } } : {}),
    })),
  ]

  return {
    version: 'scene-v1',
    units: 'metre',
    walls,
    rooms: rooms.map((r) => ({
      id: r.id,
      ...(r.name ? { name: r.name } : {}),
      type: r.type,
      floorPolygon: r.polygon.map((p) => ({ x: p.x, z: p.y })),
      area: r.area,
      materialId: floorMaterialFor(r.type, home.style),
    })),
    assets,
    lighting: { ambient: home.environment?.ambient ?? DEFAULT_AMBIENT, lights },
    materials,
  }
}
