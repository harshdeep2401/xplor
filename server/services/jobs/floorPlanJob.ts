import type { Job, Prisma } from '@prisma/client'
import { legacyToHome, withDefaultStyle } from '@xplor/home'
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
import { homeHasContent, homeProblem, loadHome } from '../home'
import { PermanentJobError, type JobContext, type JobOutcome } from './queue'

export const FLOOR_PLAN_JOB = 'floor_plan_processing'

// What the upload endpoint stores on the job so the worker can find the image.
export const floorPlanInput = z.object({
  storageKey: z.string().min(1),
  filename: z.string(),
  mimeType: z.string(),
})
export type FloorPlanInput = z.infer<typeof floorPlanInput>

// Detect the walls of an uploaded floor plan and turn them into the project's
// home document (through canvas-v2, the detection bridge: in image pixels, so
// the 2D editor shows the upload as a 1:1 trace layer under the plan). Throws PermanentJobError for outcomes retrying cannot change;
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

  // A new project's plan, in the default style (P5.6).
  const home = withDefaultStyle(legacyToHome({ canvas }).home)
  const problem = homeProblem(home)
  if (problem) throw new PermanentJobError('INVALID_DOCUMENT', problem)

  const { imageWidth, imageHeight } = result.metadata ?? {}
  return {
    metadata: result.metadata ?? undefined,
    commit: async (tx) => {
      // The user may have started drawing while detection ran: never overwrite that.
      const current = await tx.project.findUnique({ where: { id: project.id } })
      if (!current) throw new PermanentJobError('PROJECT_GONE', 'The project no longer exists.')
      if (homeHasContent((await loadHome(current)).home)) {
        throw new PermanentJobError(
          'PROJECT_NOT_EMPTY',
          'The project was edited while the plan was being processed.',
        )
      }
      await tx.project.update({
        where: { id: project.id },
        data: {
          document: home as unknown as Prisma.InputJsonValue,
          documentVersion: { increment: 1 },
          // Image pixels map 1:1 to board pixels.
          ...(imageWidth && imageHeight
            ? { canvasWidth: imageWidth, canvasHeight: imageHeight }
            : {}),
        },
      })
    },
  }
}
