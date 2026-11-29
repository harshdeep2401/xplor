import type { Job, Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../../config/db'
import { processFloorPlan } from '../aiService'
import { getObject } from '../storage'
import {
  detectionToCanvas,
  validateCanvasV2,
  validateDetectionV1,
  formatErrors,
} from '../converter'
import { LEGACY_WRITE } from '../home'
import { PermanentJobError, type JobContext, type JobOutcome } from './queue'

export const FLOOR_PLAN_JOB = 'floor_plan_processing'

// What the upload endpoint stores on the job so the worker can find the image.
export const floorPlanInput = z.object({
  storageKey: z.string().min(1),
  filename: z.string(),
  mimeType: z.string(),
})
export type FloorPlanInput = z.infer<typeof floorPlanInput>

// True if a stored canvas (legacy {elements} or canvas-v2) has any content.
export function hasDrawing(canvas: unknown): boolean {
  if (typeof canvas !== 'object' || canvas === null) return false
  const c = canvas as Record<string, unknown>
  return ['elements', 'walls', 'openings', 'labels'].some(
    (key) => Array.isArray(c[key]) && (c[key] as unknown[]).length > 0,
  )
}

// Detect the walls of an uploaded floor plan and bridge them into the project's
// canvas-v2 (sized to the image, so the 2D editor can show the upload as a 1:1
// trace layer). Throws PermanentJobError for outcomes retrying cannot change;
// anything else (the AI service unreachable, a timeout, a 5xx) is transient.
export async function runFloorPlanJob(
  job: Job,
  { reportProgress }: JobContext,
): Promise<JobOutcome> {
  const input = floorPlanInput.safeParse(job.input)
  if (!input.success) {
    throw new PermanentJobError('INVALID_JOB_INPUT', 'The job has no stored floor-plan image.')
  }
  const project = await prisma.project.findUnique({ where: { id: job.projectId } })
  if (!project) throw new PermanentJobError('PROJECT_GONE', 'The project no longer exists.')

  let image: Buffer
  try {
    image = await getObject(input.data.storageKey)
  } catch (error) {
    throw new PermanentJobError('IMAGE_MISSING', 'The uploaded image could not be read.', {
      cause: error,
    })
  }

  await reportProgress(25)
  const result = await processFloorPlan({
    jobId: job.id,
    projectId: project.id,
    image,
    filename: input.data.filename,
    mimeType: input.data.mimeType,
  })
  await reportProgress(80)

  if (result.status !== 'completed') {
    throw new PermanentJobError('DETECTION_FAILED', result.error || 'AI service reported failure')
  }
  const detection = result.detection
  if (!validateDetectionV1(detection)) {
    throw new PermanentJobError(
      'INVALID_DETECTION',
      `AI service returned invalid detection-v1: ${formatErrors(validateDetectionV1.errors)}`,
    )
  }
  const canvas = detectionToCanvas(detection, {
    pixelsPerMetre: project.scalePixelsPerMeter,
    wallHeight: project.defaultWallHeightM,
  })
  if (!validateCanvasV2(canvas)) {
    throw new PermanentJobError(
      'INVALID_CANVAS',
      `Bridged canvas failed canvas-v2: ${formatErrors(validateCanvasV2.errors)}`,
    )
  }

  const { imageWidth, imageHeight } = result.metadata ?? {}
  return {
    metadata: result.metadata ?? undefined,
    commit: async (tx) => {
      // The user may have started drawing while detection ran: never overwrite that.
      const current = await tx.project.findUnique({ where: { id: project.id } })
      if (!current) throw new PermanentJobError('PROJECT_GONE', 'The project no longer exists.')
      if (hasDrawing(current.canvas)) {
        throw new PermanentJobError(
          'PROJECT_NOT_EMPTY',
          'The project was edited while the plan was being processed.',
        )
      }
      await tx.project.update({
        where: { id: project.id },
        data: {
          canvas: canvas as unknown as Prisma.InputJsonValue,
          ...LEGACY_WRITE,
          // Image pixels map 1:1 to canvas pixels.
          ...(imageWidth && imageHeight
            ? { canvasWidth: imageWidth, canvasHeight: imageHeight }
            : {}),
        },
      })
    },
  }
}
