// Existing projects to home-v1: the 2D drawing (canvas-v2, pixels) plus the
// latest 3D scene (scene-v1, metres) become one document. Pure; the server's
// migration script and its tests call it. Legacy canvas-v1 is normalised to
// canvas-v2 by the server before it gets here.
import type { CanvasV2 } from '../../../contracts/ts/canvas-v2'
import type { SceneV1 } from '../../../contracts/ts/scene-v1'
import type { HomeV1, Item, Level, Light } from './types'

export const FIRST_LEVEL_ID = 'level-1'

export interface LegacyInput {
  canvas: CanvasV2
  // The project's active saved scene, if any (anything else is ignored).
  scene?: unknown
  // The 3D grid saved with the scene (a 3D-only project's editing area).
  grid?: { width: number; length: number; height?: number } | null
}

export interface LegacyResult {
  home: HomeV1
  // What couldn't be carried over as is, for the migration report.
  notes: string[]
}

const isSceneV1 = (s: unknown): s is SceneV1 =>
  typeof s === 'object' && s !== null && (s as { version?: unknown }).version === 'scene-v1'

export function legacyToHome({ canvas, scene, grid }: LegacyInput): LegacyResult {
  const notes: string[] = []
  const ppm = canvas.scale.pixelsPerMetre
  const m = (px: number) => px / ppm
  const taken = new Set<string>([FIRST_LEVEL_ID])
  const claim = (id: string, what: string): string => {
    let next = id
    for (let n = 2; taken.has(next); n++) next = `${id}-${n}`
    if (next !== id) notes.push(`${what} ${id} shared its id; renamed ${next}.`)
    taken.add(next)
    return next
  }

  const wallIds = new Map<string, string>()
  // A wall with no length is refused by the editors (wallSchema): leave it out.
  const drawn = canvas.walls.filter((w) => w.start.x !== w.end.x || w.start.y !== w.end.y)
  const walls = drawn.map((w) => {
    const id = claim(w.id, 'Wall')
    wallIds.set(w.id, id)
    return {
      id,
      start: { x: m(w.start.x), y: m(w.start.y) },
      end: { x: m(w.end.x), y: m(w.end.y) },
      thickness: m(w.thickness),
      ...(w.curvature ? { curvature: m(w.curvature) } : {}),
    }
  })

  const openings = (canvas.openings ?? []).flatMap((o) => {
    const wallId = wallIds.get(o.wallId)
    if (!wallId) {
      notes.push(`Opening ${o.id} was on a missing wall ${o.wallId}; dropped.`)
      return []
    }
    return [
      {
        id: claim(o.id, 'Opening'),
        type: o.type,
        wallId,
        offset: o.offset,
        width: m(o.width),
        height: o.height,
        ...(o.sillHeight ? { sillHeight: o.sillHeight } : {}),
      },
    ]
  })

  const labels = (canvas.labels ?? []).map((t) => ({
    id: claim(t.id, 'Label'),
    position: { x: m(t.position.x), y: m(t.position.y) },
    text: t.text,
    ...(t.fontSize ? { fontSize: m(t.fontSize) } : {}),
  }))

  const items: Item[] = []
  const lights: Light[] = []
  let ambient: { color: string; intensity: number } | undefined
  if (scene !== undefined && scene !== null && !isSceneV1(scene)) {
    notes.push('The saved 3D scene is in an old format; its furniture was not carried over.')
  }
  if (isSceneV1(scene)) {
    const materials = new Map((scene.materials ?? []).map((mat) => [mat.id, mat]))
    for (const a of scene.assets ?? []) {
      if (!a.source) {
        notes.push(`Object ${a.id} had no model; dropped.`)
        continue
      }
      const kind = a.kind ?? 'model'
      let baseSize = a.baseSize
      if (!baseSize) {
        baseSize = { x: 1, y: 1, z: 1 }
        if (kind === 'model') notes.push(`Object ${a.id} had no size; set to 1 m.`)
      }
      const mat = a.materialId ? materials.get(a.materialId) : undefined
      const p = a.transform.position
      items.push({
        id: claim(a.id, 'Object'),
        ...(a.name ? { name: a.name } : {}),
        kind,
        source: a.source,
        ...(a.catalogId ? { catalogId: a.catalogId } : {}),
        baseSize,
        position: { x: p.x, y: p.z, elevation: p.y },
        rotation: a.transform.rotation,
        scale: a.transform.scale,
        ...(mat?.color ? { color: mat.color } : {}),
        ...(mat?.textureUrl ? { textureUrl: mat.textureUrl } : {}),
      })
    }
    for (const l of scene.lighting?.lights ?? []) {
      // The sun (directional) is derived now, not stored.
      if (l.type === 'directional' || !l.position) continue
      lights.push({
        id: claim(l.id, 'Light'),
        type: l.type,
        position: { x: l.position.x, y: l.position.z, elevation: l.position.y },
        ...(l.target ? { target: { x: l.target.x, y: l.target.z, elevation: l.target.y } } : {}),
        color: l.color,
        intensity: l.intensity,
      })
    }
    ambient = scene.lighting?.ambient
  }

  const level: Level = {
    id: FIRST_LEVEL_ID,
    name: 'Ground floor',
    elevation: 0,
    // A 3D-only project's room height lives with its grid.
    wallHeight: walls.length === 0 && grid?.height ? grid.height : canvas.wallHeight,
    ...(walls.length === 0 && grid ? { area: { width: grid.width, length: grid.length } } : {}),
    walls,
    openings,
    labels,
    items,
    lights,
  }
  const home: HomeV1 = {
    version: 'home-v1',
    levels: [level],
    ...(ambient ? { environment: { ambient } } : {}),
    // The 2D board keeps its pixels: they map to metres at the drawing's scale.
    trace: { pixelsPerMetre: ppm, offset: { x: 0, y: 0 } },
  }
  return { home, notes }
}

// A new, empty home (a new project).
export function emptyHome(options: {
  wallHeight: number
  area?: { width: number; length: number }
}): HomeV1 {
  return {
    version: 'home-v1',
    levels: [
      {
        id: FIRST_LEVEL_ID,
        name: 'Ground floor',
        elevation: 0,
        wallHeight: options.wallHeight,
        ...(options.area ? { area: options.area } : {}),
        walls: [],
        openings: [],
        labels: [],
        items: [],
        lights: [],
      },
    ],
  }
}
