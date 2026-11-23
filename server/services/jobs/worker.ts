import { randomUUID } from 'crypto'
import { env } from '../../config/env'
import { logger } from '../../config/logger'
import { reportError } from '../errorTracking'
import {
  claimNextJob,
  PermanentJobError,
  completeJob,
  failAbandonedJobs,
  recordFailure,
  setProgress,
  type JobHandler,
} from './queue'
import { FLOOR_PLAN_JOB, runFloorPlanJob } from './floorPlanJob'

// What each kind of job runs. Only these kinds are ever claimed (a canvas →
// scene conversion, for instance, runs inside its own request).
export const handlers: Record<string, JobHandler> = {
  [FLOOR_PLAN_JOB]: runFloorPlanJob,
}

// A job's lease outlasts the longest the AI call can take, so a healthy worker
// never loses its job; a dead worker's job is picked up again after this.
export const LEASE_MS = env.AI_SERVICE_TIMEOUT_MS + 60_000

// Claim and run one job. False when there was nothing to do.
export async function processNextJob(
  workerId: string,
  jobHandlers: Record<string, JobHandler> = handlers,
  leaseMs = LEASE_MS,
): Promise<boolean> {
  await failAbandonedJobs()
  const job = await claimNextJob(workerId, Object.keys(jobHandlers), leaseMs)
  if (!job) return false

  const log = logger.child({ jobId: job.id, jobType: job.jobType, attempt: job.attempts })
  log.info('Job started')
  try {
    const outcome = await jobHandlers[job.jobType](job, {
      reportProgress: (progress) => setProgress(job, workerId, progress),
    })
    const done = await completeJob(job, workerId, outcome)
    if (done) log.info('Job completed')
    else log.warn('Job lease was lost before it finished; its result was dropped')
  } catch (error) {
    const result = await recordFailure(job, workerId, error)
    const message = error instanceof Error ? error.message : String(error)
    if (result === 'retry') log.warn({ err: error }, `Job failed, will retry: ${message}`)
    else if (result === 'failed') {
      log.error({ err: error }, `Job failed: ${message}`)
      // A permanent failure is about the input (no walls found); anything else
      // (the AI service unreachable after every retry, a bug) needs a look.
      if (!(error instanceof PermanentJobError)) {
        reportError(error, {
          tags: { area: 'jobs', jobType: job.jobType },
          extra: { jobId: job.id },
        })
      }
    } else log.warn('Job lease was lost before it failed; nothing recorded')
  }
  return true
}

export interface JobWorker {
  stop: () => Promise<void>
}

// Run jobs until stopped: back-to-back while there is work, polling otherwise.
export function startJobWorker(pollMs = env.JOB_POLL_MS): JobWorker {
  const workerId = `worker-${process.pid}-${randomUUID().slice(0, 8)}`
  let running = true
  let wake: (() => void) | undefined

  const loop = (async () => {
    logger.info({ workerId, pollMs }, 'Job worker started')
    while (running) {
      let worked = false
      try {
        worked = await processNextJob(workerId)
      } catch (error) {
        // The database being unreachable, say: wait and look again.
        logger.error({ err: error }, 'Job worker could not reach the queue')
        reportError(error, { tags: { area: 'jobs' } })
      }
      if (!worked && running) {
        await new Promise<void>((resolve) => {
          wake = resolve
          setTimeout(resolve, pollMs).unref()
        })
      }
    }
  })()

  return {
    stop: async () => {
      running = false
      wake?.()
      await loop
      logger.info({ workerId }, 'Job worker stopped')
    },
  }
}
