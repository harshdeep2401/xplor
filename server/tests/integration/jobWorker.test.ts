import { beforeEach, describe, expect, test, vi } from 'vitest'
import { prisma } from '../../config/db'
import type { FloorPlanResult } from '../../services/aiService'
import { claimNextJob, completeJob, recordFailure } from '../../services/jobs/queue'
import { processNextJob } from '../../services/jobs/worker'
import { FLOOR_PLAN_JOB } from '../../services/jobs/floorPlanJob'
import { putObject } from '../../services/storage'
import { api, createProject, signUp, twoRoomHome, type TestUser } from './helpers'

// The AI service runs on another machine; here it's replaced per test.
const processFloorPlan = vi.fn<() => Promise<FloorPlanResult>>()
vi.mock('../../services/aiService', () => ({
  processFloorPlan: (...args: unknown[]) => processFloorPlan(...(args as [])),
  getAiStatus: async () => ({ reachable: false, error: 'not in tests' }),
}))

// What would go to error tracking.
const reportError = vi.hoisted(() => vi.fn())
vi.mock('../../services/errorTracking', () => ({ reportError }))

beforeEach(() => {
  processFloorPlan.mockReset()
  reportError.mockReset()
})

const detection = {
  walls: [{ id: 'w1', startX: 0, startY: 0, endX: 400, endY: 0, thickness: 10 }],
  rooms: [],
  doors: [],
  windows: [],
}
const completed: FloorPlanResult = {
  status: 'completed',
  detection,
  metadata: { imageWidth: 640, imageHeight: 480, wallCount: 1 },
}

// A pending floor-plan job with a stored image, created straight in the database.
async function queueJob(user: TestUser, overrides: Record<string, unknown> = {}) {
  const projectId = await createProject(user)
  const storageKey = `floor-plans/${user.id}/job-worker-test.png`
  await putObject({ key: storageKey, body: Buffer.from('png') })
  const job = await prisma.job.create({
    data: {
      userId: user.id,
      projectId,
      jobType: FLOOR_PLAN_JOB,
      input: { storageKey, filename: 'p.png', mimeType: 'image/png' },
      ...overrides,
    },
  })
  return { projectId, job }
}

const fetchJob = (id: string) => prisma.job.findUniqueOrThrow({ where: { id } })

describe('claiming', () => {
  test('two workers never take the same job', async () => {
    const user = await signUp()
    await queueJob(user)
    const claims = await Promise.all([
      claimNextJob('a', [FLOOR_PLAN_JOB], 60_000),
      claimNextJob('b', [FLOOR_PLAN_JOB], 60_000),
    ])
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect(claims.find(Boolean)).toMatchObject({ status: 'processing', attempts: 1 })
  })

  test('takes due jobs oldest first, and nothing that is not due or not handled', async () => {
    const user = await signUp()
    const later = await queueJob(user, { availableAt: new Date(Date.now() + 60_000) })
    const other = await queueJob(user, { jobType: 'canvas_to_scene' })
    expect(await claimNextJob('a', [FLOOR_PLAN_JOB], 60_000)).toBeNull()

    const first = await queueJob(user, { availableAt: new Date(Date.now() - 2000) })
    const second = await queueJob(user, { availableAt: new Date(Date.now() - 1000) })
    expect((await claimNextJob('a', [FLOOR_PLAN_JOB], 60_000))?.id).toBe(first.job.id)
    expect((await claimNextJob('a', [FLOOR_PLAN_JOB], 60_000))?.id).toBe(second.job.id)
    expect(await claimNextJob('a', [FLOOR_PLAN_JOB], 60_000)).toBeNull()
    expect((await fetchJob(later.job.id)).status).toBe('pending')
    expect((await fetchJob(other.job.id)).status).toBe('pending')
  })

  test('a job whose worker died is taken again once its lease expires', async () => {
    const user = await signUp()
    const { job } = await queueJob(user)
    await claimNextJob('dead-worker', [FLOOR_PLAN_JOB], 60_000)
    // Lease still valid: not claimable.
    expect(await claimNextJob('b', [FLOOR_PLAN_JOB], 60_000)).toBeNull()

    await prisma.job.update({
      where: { id: job.id },
      data: { lockExpiresAt: new Date(Date.now() - 1000) },
    })
    const again = await claimNextJob('b', [FLOOR_PLAN_JOB], 60_000)
    expect(again).toMatchObject({ id: job.id, attempts: 2, lockedBy: 'b' })
  })

  test('a job that keeps killing its worker is failed after its last attempt', async () => {
    const user = await signUp()
    const { job } = await queueJob(user, { attempts: 3, maxAttempts: 3 })
    await prisma.job.update({
      where: { id: job.id },
      data: { status: 'processing', lockedBy: 'dead', lockExpiresAt: new Date(Date.now() - 1000) },
    })
    expect(await processNextJob('w')).toBe(false)
    expect(await fetchJob(job.id)).toMatchObject({ status: 'failed', errorCode: 'WORKER_LOST' })
  })
})

describe('running a floor-plan job', () => {
  test('writes the home document and completes the job', async () => {
    processFloorPlan.mockResolvedValueOnce(completed)
    const user = await signUp()
    const { job, projectId } = await queueJob(user)
    expect(await processNextJob('w')).toBe(true)

    expect(await fetchJob(job.id)).toMatchObject({
      status: 'completed',
      progress: 100,
      lockedBy: null,
      lockExpiresAt: null,
    })
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
    expect(project).toMatchObject({ canvasWidth: 640, canvasHeight: 480, documentVersion: 1 })
    expect(project.document).toMatchObject({
      version: 'home-v1',
      levels: [{ walls: [{ id: 'w1' }] }],
    })
    expect(await processNextJob('w')).toBe(false)
  })

  test('an unreachable AI service is retried with backoff, then the job fails', async () => {
    processFloorPlan.mockRejectedValue(new Error('Could not reach the AI service'))
    const user = await signUp()
    const { job } = await queueJob(user)

    expect(await processNextJob('w')).toBe(true)
    const retry = await fetchJob(job.id)
    expect(retry).toMatchObject({
      status: 'pending',
      attempts: 1,
      errorMessage: 'Could not reach the AI service',
    })
    expect(retry.availableAt.getTime()).toBeGreaterThan(Date.now() + 3000)
    // Not due yet: the worker leaves it alone.
    expect(await processNextJob('w')).toBe(false)
    expect(processFloorPlan).toHaveBeenCalledTimes(1)
    // A retry is not worth an alert.
    expect(reportError).not.toHaveBeenCalled()

    // Fast-forward the backoff twice more: the third attempt is the last.
    for (let attempt = 2; attempt <= 3; attempt++) {
      await prisma.job.update({ where: { id: job.id }, data: { availableAt: new Date() } })
      expect(await processNextJob('w')).toBe(true)
    }
    expect(await fetchJob(job.id)).toMatchObject({
      status: 'failed',
      attempts: 3,
      errorCode: 'RETRIES_EXHAUSTED',
      errorMessage: 'Could not reach the AI service',
    })
    expect(processFloorPlan).toHaveBeenCalledTimes(3)
    // Failing for good after every retry is.
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(reportError.mock.calls[0][1]).toEqual({
      tags: { area: 'jobs', jobType: FLOOR_PLAN_JOB },
      extra: { jobId: job.id },
    })
  })

  test('a transient failure followed by success completes the job', async () => {
    processFloorPlan
      .mockRejectedValueOnce(new Error('AI service returned HTTP 503'))
      .mockResolvedValueOnce(completed)
    const user = await signUp()
    const { job } = await queueJob(user)
    await processNextJob('w')
    await prisma.job.update({ where: { id: job.id }, data: { availableAt: new Date() } })
    await processNextJob('w')
    expect(await fetchJob(job.id)).toMatchObject({
      status: 'completed',
      attempts: 2,
      errorMessage: null,
    })
  })

  test('never overwrites a drawing made while detection ran', async () => {
    const user = await signUp()
    const { job, projectId } = await queueJob(user)
    processFloorPlan.mockImplementationOnce(async () => {
      await api()
        .put(`/api/projects/${projectId}/document`)
        .set(user.auth)
        .send({ document: twoRoomHome(), version: 0 })
        .expect(200)
      return completed
    })
    await processNextJob('w')

    expect(await fetchJob(job.id)).toMatchObject({
      status: 'failed',
      errorCode: 'PROJECT_NOT_EMPTY',
    })
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
    expect(project.document).toEqual(twoRoomHome())
    expect(project.documentVersion).toBe(1)
  })

  test('a job without a stored image fails for good', async () => {
    const user = await signUp()
    const { job } = await queueJob(user, { input: { nope: true } })
    await processNextJob('w')
    expect(await fetchJob(job.id)).toMatchObject({
      status: 'failed',
      errorCode: 'INVALID_JOB_INPUT',
    })
    expect(processFloorPlan).not.toHaveBeenCalled()
    // A permanent failure is about the input, not a bug: not reported.
    expect(reportError).not.toHaveBeenCalled()
  })
})

describe('a worker that lost its lease', () => {
  test('cannot complete or fail the job any more', async () => {
    const user = await signUp()
    const { job } = await queueJob(user)
    const mine = await claimNextJob('slow', [FLOOR_PLAN_JOB], 60_000)
    expect(mine).not.toBeNull()
    await prisma.job.update({
      where: { id: job.id },
      data: { lockExpiresAt: new Date(Date.now() - 1000) },
    })
    await claimNextJob('fast', [FLOOR_PLAN_JOB], 60_000)

    const commit = vi.fn()
    expect(await completeJob(mine!, 'slow', { commit })).toBe(false)
    expect(commit).not.toHaveBeenCalled()
    expect(await recordFailure(mine!, 'slow', new Error('late'))).toBe('lost')
    expect(await fetchJob(job.id)).toMatchObject({ status: 'processing', lockedBy: 'fast' })
  })
})
