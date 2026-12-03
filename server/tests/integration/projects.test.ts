import fs from 'fs'
import path from 'path'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { prisma } from '../../config/db'
import { env } from '../../config/env'
import type { FloorPlanResult } from '../../services/aiService'
import { processNextJob } from '../../services/jobs/worker'
import {
  api,
  createProject,
  errorOf,
  planProject,
  signUp,
  twoRoomHome,
  type TestUser,
} from './helpers'

// The AI service runs on another machine; here it's replaced per test.
const processFloorPlan = vi.fn<() => Promise<FloorPlanResult>>()
vi.mock('../../services/aiService', () => ({
  processFloorPlan: (...args: unknown[]) => processFloorPlan(...(args as [])),
  getAiStatus: async () => ({ reachable: false, error: 'not in tests' }),
}))

beforeEach(() => {
  processFloorPlan.mockReset()
})

// A tiny valid PNG header is enough: the server checks the type, not the pixels.
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')

// Upload a plan (202: queued) and return the new job's id.
async function upload(user: TestUser, projectId: string): Promise<string> {
  const res = await api()
    .post(`/api/projects/${projectId}/upload-floor-plan`)
    .set(user.auth)
    .attach('floorPlan', png, { filename: 'p.png', contentType: 'image/png' })
    .expect(202)
  return res.body.job.id as string
}

// Let the background worker take the next job (the server starts it in server.ts).
const runWorker = () => processNextJob('test-worker')

describe('project CRUD', () => {
  test('create → list → get → delete', async () => {
    const user = await signUp()
    const created = await api()
      .post('/api/projects')
      .set(user.auth)
      .send({ name: '  Flat  ', canvasWidth: 1200, canvasHeight: 900 })
      .expect(201)
    const project = created.body.project
    expect(project).toMatchObject({ name: 'Flat', canvasWidth: 1200, type: '2d', userId: user.id })
    expect(project).not.toHaveProperty('_id')
    // The plan is the home document (its own endpoint); the legacy canvas is not sent.
    expect(project).not.toHaveProperty('canvas')
    expect(project).not.toHaveProperty('document')
    expect(project).toMatchObject({ scalePixelsPerMeter: 40, defaultWallHeightM: 2.7 })

    const second = await createProject(user, { name: 'Second', type: '3d', canvasWidth: 7.5 })
    const list = await api().get('/api/projects').set(user.auth).expect(200)
    expect(list.body.projects.map((p: { id: string }) => p.id)).toEqual([second, project.id])
    expect(list.body.projects[0].canvasWidth).toBe(8)

    await api().get(`/api/projects/${project.id}`).set(user.auth).expect(200)

    // The old canvas save is gone: plans are saved as the home document.
    await api().put(`/api/projects/${project.id}`).set(user.auth).send({ canvas: {} }).expect(404)

    await api().delete(`/api/projects/${project.id}`).set(user.auth).expect(200)
    const gone = await api().get(`/api/projects/${project.id}`).set(user.auth).expect(404)
    expect(errorOf(gone).code).toBe('PROJECT_NOT_FOUND')
  })

  test('defaults: untitled 2D project of 2000 × 2000 px', async () => {
    const user = await signUp()
    const res = await api().post('/api/projects').set(user.auth).send({}).expect(201)
    expect(res.body.project).toMatchObject({
      name: 'Untitled Floor Plan',
      type: '2d',
      canvasWidth: 2000,
      canvasHeight: 2000,
    })
  })

  test("someone else's project is not found — and is left untouched", async () => {
    const owner = await signUp('Owner')
    const other = await signUp('Other')
    const id = await createProject(owner)

    for (const [method, path] of [
      ['get', `/api/projects/${id}`],
      ['delete', `/api/projects/${id}`],
    ] as const) {
      const res = await api()[method](path).set(other.auth).expect(404)
      expect(errorOf(res).code).toBe('PROJECT_NOT_FOUND')
    }
    await api()
      .put(`/api/projects/${id}/document`)
      .set(other.auth)
      .send({ document: twoRoomHome(), version: 0 })
      .expect(404)

    const list = await api().get('/api/projects').set(other.auth).expect(200)
    expect(list.body.projects).toEqual([])
    expect(await prisma.project.findUnique({ where: { id } })).toMatchObject({ name: 'Plan' })
  })

  test('rejects bad input before touching the database', async () => {
    const user = await signUp()
    const id = await createProject(user)
    expect(errorOf(await api().get('/api/projects/bad%20id').set(user.auth).expect(400)).code).toBe(
      'VALIDATION_FAILED',
    )
    await api().post('/api/projects').set(user.auth).send({ type: 'vr' }).expect(400)
    await api().post('/api/projects').set(user.auth).send({ canvasWidth: -1 }).expect(400)
    const notHome = await api()
      .put(`/api/projects/${id}/document`)
      .set(user.auth)
      .send({ document: { elements: [] }, version: 0 })
      .expect(400)
    expect(errorOf(notHome).message).toMatch(/^must be a valid home-v1/)
  })
})

describe('POST /api/projects/:id/upload-floor-plan', () => {
  const detection = {
    walls: [
      { id: 'w1', startX: 0, startY: 0, endX: 400, endY: 0, thickness: 10 },
      { id: 'w2', startX: 400, startY: 0, endX: 400, endY: 300, thickness: 10 },
    ],
    rooms: [],
    doors: [],
    windows: [],
  }

  test('stores the image and turns the detection into the home document', async () => {
    processFloorPlan.mockResolvedValueOnce({
      status: 'completed',
      detection,
      metadata: { imageWidth: 640, imageHeight: 480, wallCount: 2 },
    })
    const user = await signUp()
    const id = await createProject(user)

    // The request only stores the image and queues the job: no detection yet.
    const res = await api()
      .post(`/api/projects/${id}/upload-floor-plan`)
      .set(user.auth)
      .attach('floorPlan', png, { filename: 'my plan.png', contentType: 'image/png' })
      .expect(202)
    expect(res.body.job).toMatchObject({ status: 'pending', jobType: 'floor_plan_processing' })
    expect(processFloorPlan).not.toHaveBeenCalled()

    await runWorker()
    const job = (await api().get(`/api/jobs/${res.body.job.id}`).set(user.auth).expect(200)).body
      .job
    expect(job).toMatchObject({ status: 'completed', progress: 100, attempts: 1 })
    expect(job.metadata).toMatchObject({ wallCount: 2, originalFilename: 'my plan.png' })
    const project = (await api().get(`/api/projects/${id}`).set(user.auth).expect(200)).body.project
    expect(project).toMatchObject({ canvasWidth: 640, canvasHeight: 480, documentVersion: 1 })
    const doc = (await api().get(`/api/projects/${id}/document`).set(user.auth).expect(200)).body
    expect(doc).toMatchObject({ derived: false, version: 1 })
    expect(doc.document.style).toBe('modern') // the default style (P5.6)
    expect(doc.document.levels[0].walls).toHaveLength(2)
    // In metres: the detection's 400 image px at the project's 40 px/m are 10 m.
    expect(doc.document.levels[0].walls[0].end.x).toBe(10)
    expect(doc.document.trace.pixelsPerMetre).toBe(40)

    // The image is stored under UPLOAD_DIR. The API hands out a signed link to it
    // (the database keeps only the reference); without the signature it is private.
    expect(project.floorPlanUrl).toMatch(/^\/uploads\/floor-plans\/.+-my_plan\.png\?exp=\d+&sig=/)
    const [bare] = project.floorPlanUrl.split('?')
    expect(fs.readFileSync(path.join(env.UPLOAD_DIR, bare.replace('/uploads/', '')))).toEqual(png)
    expect((await api().get(project.floorPlanUrl).expect(200)).body).toEqual(png)
    expect(errorOf(await api().get(bare).expect(403)).code).toBe('INVALID_FILE_LINK')
    await api().get(project.floorPlanUrl.replace('my_plan', 'other_plan')).expect(403)
    expect((await prisma.project.findUniqueOrThrow({ where: { id } })).floorPlanUrl).toBe(bare)
    // The list endpoint signs too.
    const listed = (await api().get('/api/projects').set(user.auth).expect(200)).body.projects
    expect(listed[0].floorPlanUrl).toMatch(/\?exp=\d+&sig=/)
  })

  test('a failed detection is recorded on the job; the upload still succeeds', async () => {
    processFloorPlan.mockResolvedValueOnce({ status: 'failed', error: 'No walls found' })
    const user = await signUp()
    const id = await createProject(user)
    const job = await upload(user, id)
    await runWorker()
    expect(await prisma.job.findUniqueOrThrow({ where: { id: job } })).toMatchObject({
      status: 'failed',
      errorMessage: 'No walls found',
      errorCode: 'DETECTION_FAILED',
      attempts: 1,
    })
  })

  test('a bad detection fails the job without retrying', async () => {
    processFloorPlan.mockResolvedValueOnce({ status: 'completed', detection: { walls: 'nope' } })
    const user = await signUp()
    const job = await upload(user, await createProject(user))
    await runWorker()
    const row = await prisma.job.findUniqueOrThrow({ where: { id: job } })
    expect(row).toMatchObject({ status: 'failed', errorCode: 'INVALID_DETECTION' })
    expect(row.errorMessage).toMatch(/invalid detection-v1/)
  })

  test('refuses a second upload while one is being processed', async () => {
    const user = await signUp()
    const id = await createProject(user)
    await upload(user, id)
    const again = await api()
      .post(`/api/projects/${id}/upload-floor-plan`)
      .set(user.auth)
      .attach('floorPlan', png, { filename: 'p.png', contentType: 'image/png' })
      .expect(409)
    expect(errorOf(again).code).toBe('FLOOR_PLAN_IN_PROGRESS')
  })

  test('refuses a project that already has a plan, a wrong file type, or no file', async () => {
    const user = await signUp()
    const { projectId: id } = await planProject(user)
    const busy = await api()
      .post(`/api/projects/${id}/upload-floor-plan`)
      .set(user.auth)
      .attach('floorPlan', png, { filename: 'p.png', contentType: 'image/png' })
      .expect(409)
    expect(errorOf(busy).code).toBe('PROJECT_NOT_EMPTY')

    const fresh = await createProject(user)
    const pdf = await api()
      .post(`/api/projects/${fresh}/upload-floor-plan`)
      .set(user.auth)
      .attach('floorPlan', Buffer.from('%PDF'), {
        filename: 'p.pdf',
        contentType: 'application/pdf',
      })
      .expect(400)
    expect(errorOf(pdf).code).toBe('INVALID_FILE_TYPE')

    const disguised = await api()
      .post(`/api/projects/${fresh}/upload-floor-plan`)
      .set(user.auth)
      .attach('floorPlan', Buffer.from('<html><script>alert(1)</script>'), {
        filename: 'plan.png',
        contentType: 'image/png',
      })
      .expect(400)
    expect(errorOf(disguised).code).toBe('INVALID_FILE_CONTENT')

    const none = await api()
      .post(`/api/projects/${fresh}/upload-floor-plan`)
      .set(user.auth)
      .expect(400)
    expect(errorOf(none).code).toBe('NO_FILE')
    expect(processFloorPlan).not.toHaveBeenCalled()
  })
})

describe('jobs', () => {
  test('list with filters, get one, and move it through its lifecycle', async () => {
    processFloorPlan.mockResolvedValue({ status: 'failed', error: 'x' })
    const user = await signUp()
    const a = await createProject(user)
    const b = await createProject(user)
    for (const id of [a, b]) {
      await upload(user, id)
      await runWorker()
    }

    const all = await api().get('/api/jobs').set(user.auth).expect(200)
    expect(all.body.jobs).toHaveLength(2)
    const forA = await api().get(`/api/jobs?projectId=${a}`).set(user.auth).expect(200)
    expect(forA.body.jobs).toHaveLength(1)
    const jobId = forA.body.jobs[0].id
    const failed = await api().get('/api/jobs?status=failed').set(user.auth).expect(200)
    expect(failed.body.jobs).toHaveLength(2)
    await api().get('/api/jobs?status=done').set(user.auth).expect(400)

    await api().get(`/api/jobs/${jobId}`).set(user.auth).expect(200)
    const updated = await api()
      .patch(`/api/jobs/${jobId}/status`)
      .set(user.auth)
      .send({ status: 'completed', metadata: { note: 'by hand' } })
      .expect(200)
    expect(updated.body.job).toMatchObject({ status: 'completed', durationMinutes: 0 })
    expect(updated.body.job.metadata).toMatchObject({ note: 'by hand', mimeType: 'image/png' })
    expect(updated.body.job.completedAt).toBeTruthy()

    await api()
      .patch(`/api/jobs/${jobId}/status`)
      .set(user.auth)
      .send({ status: 'processing', errorMessage: 'retrying' })
      .expect(200)
    await api().patch(`/api/jobs/${jobId}/status`).set(user.auth).send({ status: 'x' }).expect(400)
  })

  test("someone else's job is not found", async () => {
    processFloorPlan.mockResolvedValue({ status: 'failed', error: 'x' })
    const owner = await signUp()
    const other = await signUp()
    const id = await createProject(owner)
    const jobId = await upload(owner, id)

    expect(errorOf(await api().get(`/api/jobs/${jobId}`).set(other.auth).expect(404)).code).toBe(
      'JOB_NOT_FOUND',
    )
    await api()
      .patch(`/api/jobs/${jobId}/status`)
      .set(other.auth)
      .send({ status: 'completed' })
      .expect(404)
    const theirs = await api().get('/api/jobs').set(other.auth).expect(200)
    expect(theirs.body.jobs).toEqual([])
  })
})
