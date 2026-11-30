import { editingArea, type HomeV1, type Point } from '@xplor/home'
import { LEGACY_PIXELS_PER_METRE, SNAP_DISTANCE_PX } from '../../editor/plan2d/plan2d'
import type { ProjectInfo } from '../home/useProjectHome'

// How the plan (metres) lies on the 2D board (pixels): the document's `trace`
// says how many board pixels make a metre and where the board's corner is.
// The stage draws in board pixels (and the uploaded floor plan 1:1 on them),
// so the tools turn the pointer into metres here, and shapes the other way.
export interface PlanView {
  ppm: number
  origin: Point // the board's top-left corner, in plan metres
  board: { width: number; height: number } // board pixels
  toPx: (p: Point) => Point
  toMetres: (p: Point) => Point
  // The snapping distance in metres.
  snapMetres: number
}

// A point on the stage's element (pixels from its top-left corner) → board
// pixels, through the stage's pan (x, y) and zoom (scale).
export function stageToBoard(p: Point, stage: { x: number; y: number; scale: number }): Point {
  return { x: (p.x - stage.x) / stage.scale, y: (p.y - stage.y) / stage.scale }
}

export function planViewOf(
  doc: HomeV1,
  project: Pick<ProjectInfo, 'canvasWidth' | 'canvasHeight' | 'type' | 'scalePixelsPerMeter'>,
): PlanView {
  const ppm = doc.trace?.pixelsPerMetre ?? project.scalePixelsPerMeter ?? LEGACY_PIXELS_PER_METRE
  let origin = doc.trace?.offset ?? { x: 0, y: 0 }
  let board = { width: project.canvasWidth, height: project.canvasHeight }
  if (project.type === '3d') {
    // A 3D project has no drawing board: its editing area (centred on the
    // origin) is the board.
    const area = editingArea(doc.levels[0])
    origin = { x: area.centre.x - area.width / 2, y: area.centre.y - area.length / 2 }
    board = { width: area.width * ppm, height: area.length * ppm }
  }
  return {
    ppm,
    origin,
    board,
    toPx: (p) => ({ x: (p.x - origin.x) * ppm, y: (p.y - origin.y) * ppm }),
    toMetres: (p) => ({ x: origin.x + p.x / ppm, y: origin.y + p.y / ppm }),
    snapMetres: SNAP_DISTANCE_PX / ppm,
  }
}
