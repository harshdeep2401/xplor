// A level of a home as the legacy canvas-v2 (pixels). Only for the transition
// (H3–H5 of docs/plans/f9-home-document-design.md): the old 3D editor still
// converts the stored canvas, so the server keeps a canvas-v2 copy of the
// document's plan. Lossy: canvas-v2 has no per-wall height and no furniture.
import type { CanvasV2 } from '../../../contracts/ts/canvas-v2'
import type { HomeV1 } from './types'

export const LEGACY_PIXELS_PER_METRE = 40

export function homeToCanvasV2(home: HomeV1, levelId = home.levels[0].id): CanvasV2 {
  const level = home.levels.find((l) => l.id === levelId) ?? home.levels[0]
  const ppm = home.trace?.pixelsPerMetre ?? LEGACY_PIXELS_PER_METRE
  const px = (m: number) => m * ppm
  const point = (p: { x: number; y: number }) => ({ x: px(p.x), y: px(p.y) })
  return {
    version: 'canvas-v2',
    scale: { pixelsPerMetre: ppm },
    wallHeight: level.wallHeight,
    walls: level.walls.map((w) => ({
      id: w.id,
      start: point(w.start),
      end: point(w.end),
      thickness: px(w.thickness),
      ...(w.curvature ? { curvature: px(w.curvature) } : {}),
    })),
    openings: level.openings.map((o) => ({
      id: o.id,
      type: o.type,
      wallId: o.wallId,
      offset: o.offset,
      width: px(o.width),
      height: o.height,
      ...(o.sillHeight ? { sillHeight: o.sillHeight } : {}),
    })),
    labels: level.labels.map((t) => ({
      id: t.id,
      position: point(t.position),
      text: t.text,
      ...(t.fontSize ? { fontSize: px(t.fontSize) } : {}),
    })),
  }
}
