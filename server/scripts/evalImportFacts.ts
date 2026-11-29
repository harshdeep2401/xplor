// What the floor-plan import makes of a detection, for the AI service's
// evaluation (Ai-service/eval/evaluate.py, through scripts/evalImport.ts).
// The same steps as the import job (services/jobs/floorPlanJob.ts):
// detectionToCanvas (weld, split, attach openings) -> legacyToHome ->
// describeLevel, at the default scale, reported back in IMAGE PIXELS so the
// eval can compare it with the labelled plan. Pure.
import {
  describeLevel,
  pointAlongWall,
  roomTypeFromName,
  wallLength,
  legacyToHome,
  type RoomType,
} from '@xplor/home'
import { detectionToCanvas, validateCanvasV2, validateDetectionV1 } from '../services/converter'
import { DEFAULT_PIXELS_PER_METRE } from '../services/converter/defaults'
import type { DetectionV1 } from '../services/converter/types'

type Px = [number, number]

export interface ImportFacts {
  // The walls of the stored plan: [x1, y1, x2, y2, thickness], image px.
  walls: [number, number, number, number, number][]
  // Doors and windows that survived the bridge; `fits` = lies within its wall.
  openings: { type: 'door' | 'window'; x: number; y: number; width: number; fits: boolean }[]
  // Closed rooms and the type the app gives them (no labels: from size and shape).
  rooms: { type: RoomType; points: Px[] }[]
}

export interface EvalImportInput {
  detections: Record<string, unknown>
  // Room names from the labels, to type them the way the app types a named room.
  roomNames?: string[]
}

export interface EvalImportOutput {
  // null: the detection or the bridged canvas failed its contract.
  plans: Record<string, ImportFacts | null>
  roomNameTypes: Record<string, RoomType | null>
}

const round = (v: number): number => Math.round(v * 100) / 100

export function importFacts(detection: unknown): ImportFacts | null {
  if (!validateDetectionV1(detection)) return null
  const ppm = DEFAULT_PIXELS_PER_METRE
  const canvas = detectionToCanvas(detection as DetectionV1, { pixelsPerMetre: ppm })
  if (!validateCanvasV2(canvas)) return null
  const level = legacyToHome({ canvas }).home.levels[0]
  const facts = describeLevel(level)
  const px = (m: number): number => round(m * ppm)

  const misfits = new Set(
    facts.conflicts.flatMap((c) =>
      c.kind === 'openingDoesNotFit' || c.kind === 'openingWithoutWall' ? [c.openingId] : [],
    ),
  )
  const walls = new Map(level.walls.map((w) => [w.id, w]))
  return {
    walls: level.walls.map((w) => [
      px(w.start.x),
      px(w.start.y),
      px(w.end.x),
      px(w.end.y),
      px(w.thickness),
    ]),
    openings: level.openings.flatMap((o) => {
      const wall = walls.get(o.wallId)
      if (!wall || wallLength(wall) === 0) return []
      const at = pointAlongWall(wall, o.offset)
      return [
        { type: o.type, x: px(at.x), y: px(at.y), width: px(o.width), fits: !misfits.has(o.id) },
      ]
    }),
    rooms: facts.rooms.map((r) => ({
      type: r.type,
      points: r.polygon.map((p): Px => [px(p.x), px(p.y)]),
    })),
  }
}

export function evalImport({ detections, roomNames = [] }: EvalImportInput): EvalImportOutput {
  const plans: Record<string, ImportFacts | null> = {}
  for (const [key, detection] of Object.entries(detections)) plans[key] = importFacts(detection)
  const roomNameTypes: Record<string, RoomType | null> = {}
  for (const name of roomNames) roomNameTypes[name] = roomTypeFromName(name)
  return { plans, roomNameTypes }
}
