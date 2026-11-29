// Shared pieces for the integration tests: the app, signed-in users, and
// sample plans.
import request from 'supertest'
import type { Prisma } from '@prisma/client'
import { legacyToHome, type HomeV1 } from '@xplor/home'
import { createApp } from '../../app'
import { prisma } from '../../config/db'
import type { CanvasV2 } from '../../services/converter'

export const app = createApp()
export const api = () => request(app)

let counter = 0

export interface TestUser {
  id: string
  email: string
  // The session token, as the browser would hold it in its cookie.
  token: string
  // Headers that make a request come from this user.
  auth: { Cookie: string }
}

// The session cookie a response sets, as a request header.
export function sessionCookie(res: request.Response): { Cookie: string } {
  const set = ([] as string[]).concat(res.headers['set-cookie'] ?? [])
  const cookie = set.find((c) => c.startsWith('xplor_session='))
  if (!cookie) throw new Error('The response did not set a session cookie')
  return { Cookie: cookie.split(';')[0] }
}

// Register a fresh user through the API and sign them in.
export async function signUp(name = 'Test User'): Promise<TestUser> {
  counter += 1
  const email = `user${counter}-${Date.now()}@example.test`
  const res = await api()
    .post('/api/auth/register')
    .send({ name, email, password: 'Testing123' })
    .expect(201)
  const auth = sessionCookie(res)
  return { id: res.body.user.id, email, token: auth.Cookie.split('=')[1], auth }
}

// Create a project for `user` through the API; returns its id.
export async function createProject(
  user: TestUser,
  body: Record<string, unknown> = { name: 'Plan' },
): Promise<string> {
  const res = await api().post('/api/projects').set(user.auth).send(body).expect(201)
  return res.body.project.id as string
}

// A 5 × 4 m living room next to a 3.6 × 4 m bedroom, joined by a door.
// 100 px = 1 m.
export function twoRoomCanvas(): CanvasV2 {
  return {
    version: 'canvas-v2',
    scale: { pixelsPerMetre: 100 },
    wallHeight: 2.8,
    walls: [
      { id: 'n1', start: { x: 0, y: 0 }, end: { x: 500, y: 0 }, thickness: 10 },
      { id: 'n2', start: { x: 500, y: 0 }, end: { x: 860, y: 0 }, thickness: 10 },
      { id: 'e', start: { x: 860, y: 0 }, end: { x: 860, y: 400 }, thickness: 10 },
      { id: 's2', start: { x: 860, y: 400 }, end: { x: 500, y: 400 }, thickness: 10 },
      { id: 's1', start: { x: 500, y: 400 }, end: { x: 0, y: 400 }, thickness: 10 },
      { id: 'w', start: { x: 0, y: 400 }, end: { x: 0, y: 0 }, thickness: 10 },
      { id: 'mid', start: { x: 500, y: 0 }, end: { x: 500, y: 400 }, thickness: 10 },
    ],
    openings: [{ id: 'd1', type: 'door', wallId: 'mid', offset: 0.75, width: 90, height: 2.1 }],
    labels: [
      { id: 'l1', position: { x: 250, y: 200 }, text: 'Living room' },
      { id: 'l2', position: { x: 680, y: 200 }, text: 'Bedroom' },
    ],
  }
}

// The two-room plan as a home document (metres).
export const twoRoomHome = (): HomeV1 => legacyToHome({ canvas: twoRoomCanvas() }).home

// A project whose home document is the two-room plan (saved through the API).
export async function planProject(
  user: TestUser,
  home: HomeV1 = twoRoomHome(),
): Promise<{ projectId: string; home: HomeV1; version: number }> {
  const projectId = await createProject(user)
  const res = await api()
    .put(`/api/projects/${projectId}/document`)
    .set(user.auth)
    .send({ document: home, version: 0 })
    .expect(200)
  return { projectId, home, version: res.body.version as number }
}

// A project as the editors before F9 left it: a canvas, and optionally an
// active scene, but no home document. Written straight to the database, as
// nothing writes these any more; the API derives the document from them.
export async function legacyProject(
  user: TestUser,
  legacy: { canvas: unknown; sceneData?: unknown; metadata?: unknown },
): Promise<string> {
  const projectId = await createProject(user)
  await prisma.project.update({
    where: { id: projectId },
    data: { canvas: legacy.canvas as Prisma.InputJsonValue },
  })
  if (legacy.sceneData) {
    await prisma.scene.create({
      data: {
        projectId,
        version: 1,
        isActive: true,
        sceneData: legacy.sceneData as Prisma.InputJsonValue,
        ...(legacy.metadata ? { metadata: legacy.metadata as Prisma.InputJsonValue } : {}),
      },
    })
  }
  return projectId
}

// The `{ message, code }` every error response carries.
export const errorOf = (res: request.Response) => ({
  code: res.body.code as string,
  message: res.body.message as string,
})
