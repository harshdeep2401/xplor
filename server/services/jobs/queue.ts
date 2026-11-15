import type { Job, Prisma } from '@prisma/client'
import { prisma } from '../../config/db'

// The job queue, on the Job table. A worker claims one job at a time with
// `FOR UPDATE SKIP LOCKED`, so several workers (or a restarted one) never take
// the same job. A claim is a lease: if the worker dies, the lease expires and
// another claim takes the job again, until it has used up `maxAttempts`.
//
// Lifecycle: pending → processing → completed | failed, or back to pending
// (with a later `availableAt`) when a transport failure is worth retrying.

// A failure retrying cannot fix (the AI service reported no walls, the detection
// is malformed, the project changed meanwhile). Any other error a handler throws
// counts as transient and is retried with backoff.
export class PermanentJobError extends Error {
  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'PermanentJobError'
  }
}

export interface JobOutcome {
  // Merged into job.metadata.
  metadata?: Record<string, unknown>
  // Runs in the same transaction that marks the job completed, so the job's
  // result and its side effects (the project's canvas) land together or not at all.
  commit?: (tx: Prisma.TransactionClient) => Promise<void>
}

export interface JobContext {
  // Progress (0–100) the client can show while the job runs.
  reportProgress: (progress: number) => Promise<void>
}

export type JobHandler = (job: Job, context: JobContext) => Promise<JobOutcome>

const BACKOFF_BASE_MS = 5_000
const BACKOFF_MAX_MS = 60_000

// How long to wait before attempt n+1, after attempt n failed: 5 s, 10 s, 20 s…
// capped at a minute.
export function backoffMs(attempts: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(attempts - 1, 0), BACKOFF_MAX_MS)
}

export type FailureDecision =
  { action: 'fail'; code: string } | { action: 'retry'; delayMs: number }

// Retry transient errors until the attempts run out; never retry permanent ones.
export function decideFailure(
  error: unknown,
  attempts: number,
  maxAttempts: number,
): FailureDecision {
  if (error instanceof PermanentJobError) return { action: 'fail', code: error.code }
  if (attempts >= maxAttempts) return { action: 'fail', code: 'RETRIES_EXHAUSTED' }
  return { action: 'retry', delayMs: backoffMs(attempts) }
}

// Jobs whose worker died on their last attempt: nobody will claim them again,
// so close them out as failed.
export async function failAbandonedJobs(): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "Job"
    SET status = 'failed', "completedAt" = now(), "updatedAt" = now(),
        "errorCode" = 'WORKER_LOST', "errorMessage" = 'The job was interrupted and ran out of attempts.',
        "lockedAt" = NULL, "lockExpiresAt" = NULL, "lockedBy" = NULL
    WHERE status = 'processing' AND "lockExpiresAt" < now() AND attempts >= "maxAttempts"`
}

// Take the next due job (or one whose lease expired), if any. The select and the
// update are one statement, so the row lock is held until the claim is written.
export async function claimNextJob(
  workerId: string,
  jobTypes: string[],
  leaseMs: number,
): Promise<Job | null> {
  if (jobTypes.length === 0) return null
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "Job"
    SET status = 'processing', attempts = attempts + 1, progress = 10,
        "lockedAt" = now(), "lockExpiresAt" = now() + (${leaseMs}::double precision * interval '1 millisecond'),
        "lockedBy" = ${workerId}, "errorMessage" = NULL, "errorCode" = NULL, "updatedAt" = now()
    WHERE id = (
      SELECT id FROM "Job"
      WHERE "jobType" = ANY(${jobTypes})
        AND (
          (status = 'pending' AND "availableAt" <= now())
          OR (status = 'processing' AND "lockExpiresAt" < now() AND attempts < "maxAttempts")
        )
      ORDER BY "availableAt"
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`
  const claimed = rows[0]
  return claimed ? prisma.job.findUnique({ where: { id: claimed.id } }) : null
}

// Report progress (0–100) for the client to show. Only the job's current owner
// may write.
export async function setProgress(job: Job, workerId: string, progress: number): Promise<void> {
  await prisma.job.updateMany({
    where: { id: job.id, lockedBy: workerId, status: 'processing' },
    data: { progress },
  })
}

const released = {
  lockedAt: null,
  lockExpiresAt: null,
  lockedBy: null,
} as const

// Mark the job completed and run the handler's side effects in the same
// transaction. False if this worker no longer owns the job (its lease expired
// and someone else took over): nothing is written then.
export async function completeJob(
  job: Job,
  workerId: string,
  outcome: JobOutcome,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.job.updateMany({
      where: { id: job.id, lockedBy: workerId, status: 'processing' },
      data: {
        status: 'completed',
        progress: 100,
        completedAt: new Date(),
        errorMessage: null,
        errorCode: null,
        metadata: {
          ...((job.metadata as Record<string, unknown> | null) ?? {}),
          ...outcome.metadata,
        } as Prisma.InputJsonValue,
        ...released,
      },
    })
    if (count === 0) return false
    await outcome.commit?.(tx)
    return true
  })
}

// Record a failed attempt: retry later, or fail for good. False if this worker
// no longer owns the job.
export async function recordFailure(
  job: Job,
  workerId: string,
  error: unknown,
): Promise<'retry' | 'failed' | 'lost'> {
  const message = error instanceof Error ? error.message : String(error)
  const decision = decideFailure(error, job.attempts, job.maxAttempts)
  const where = { id: job.id, lockedBy: workerId, status: 'processing' }

  const { count } =
    decision.action === 'retry'
      ? await prisma.job.updateMany({
          where,
          data: {
            status: 'pending',
            availableAt: new Date(Date.now() + decision.delayMs),
            errorMessage: message,
            ...released,
          },
        })
      : await prisma.job.updateMany({
          where,
          data: {
            status: 'failed',
            completedAt: new Date(),
            errorCode: decision.code,
            errorMessage: message,
            ...released,
          },
        })
  if (count === 0) return 'lost'
  return decision.action === 'retry' ? 'retry' : 'failed'
}
