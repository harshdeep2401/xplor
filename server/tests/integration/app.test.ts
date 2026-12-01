import { describe, expect, test, vi } from 'vitest'
import { prisma } from '../../config/db'
import { api, errorOf, signUp } from './helpers'

vi.mock('../../services/aiService', () => ({
  processFloorPlan: vi.fn(),
  getAiStatus: async () => ({ reachable: false, route: null, error: 'AI service offline' }),
}))

describe('health checks', () => {
  // The AI service is offline in these tests (mocked above, and
  // FASTAPI_WEBHOOK_URL is a .invalid host): /ready must not depend on it, so the server stays in
  // rotation while the GPU PC is off. Its reachability is on System Status only.
  test('live and ready (the test database answers; the AI service is not consulted)', async () => {
    expect((await api().get('/live').expect(200)).body).toEqual({ status: 'ok' })
    expect((await api().get('/ready').expect(200)).body).toEqual({ status: 'ready' })
    await api().get('/').expect(200)
  })
})

describe('GET /api/assets', () => {
  test('lists the whole furniture catalog with real-world sizes', async () => {
    const user = await signUp()
    const res = await api().get('/api/assets').set(user.auth).expect(200)
    expect(res.body.assets.length).toBeGreaterThanOrEqual(100)
    const sofa = res.body.assets.find((a: { name: string }) => a.name === 'Sofa')
    expect(sofa).toMatchObject({
      id: 'kenney-loungeSofa',
      fileUrl: '/static/furniture/models/loungeSofa.glb',
      placement: 'floor',
      roomTypes: expect.arrayContaining(['living']),
      dimensions: { x: expect.any(Number), y: expect.any(Number), z: expect.any(Number) },
      styles: ['simple'],
      credit: {
        author: 'Kenney',
        license: 'CC0-1.0',
        url: 'https://kenney.nl/assets/furniture-kit',
      },
    })
    // The model behind it is served.
    await api().get(sofa.fileUrl).expect(200)
  })

  test('needs a signed-in user', async () => {
    await api().get('/api/assets').expect(401)
  })

  test('credits are public: one line for the Kenney kit with every item', async () => {
    const res = await api().get('/api/assets/credits').expect(200)
    const kenney = res.body.credits.find((c: { author: string }) => c.author === 'Kenney')
    expect(kenney).toMatchObject({
      title: 'Furniture Kit 2.0',
      license: 'CC0-1.0',
      licenseName: 'CC0 1.0',
      url: 'https://kenney.nl/assets/furniture-kit',
    })
    expect(kenney.items).toContain('Sofa')
    expect(kenney.items.length).toBeGreaterThanOrEqual(100)
  })
})

describe('GET /api/system/status', () => {
  test('reports the server, database and AI service', async () => {
    const user = await signUp()
    await prisma.user.update({ where: { id: user.id }, data: { role: 'admin' } })
    const res = await api().get('/api/system/status').set(user.auth).expect(200)
    expect(res.body).toMatchObject({
      server: { ok: true, node: process.version },
      database: { ok: true, latencyMs: expect.any(Number) },
      ai: { reachable: false, error: 'AI service offline' },
      recentCalls: expect.any(Array),
    })
  })
})

describe('error responses', () => {
  test('unknown routes, bad JSON and CORS', async () => {
    const user = await signUp()
    expect(errorOf(await api().get('/api/nope').set(user.auth).expect(404)).code).toBe(
      'ROUTE_NOT_FOUND',
    )
    const badJson = await api()
      .post('/api/projects')
      .set(user.auth)
      .set('Content-Type', 'application/json')
      .send('{"name": ')
      .expect(400)
    expect(errorOf(badJson)).toEqual({
      code: 'INVALID_JSON',
      message: 'The request body is not valid JSON.',
    })

    const allowed = await api().get('/live').set('Origin', 'http://localhost:5173')
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173')
    const blocked = await api().get('/live').set('Origin', 'https://evil.example')
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('hardening', () => {
  test('every response has a request id and the security headers', async () => {
    const res = await api().get('/live').expect(200)
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-powered-by']).toBeUndefined()
    // The client (another origin) may read the request id.
    const cors = await api().get('/live').set('Origin', 'http://localhost:5173')
    expect(cors.headers['access-control-expose-headers']).toMatch(/X-Request-Id/i)
  })

  test('JSON bodies over 2 MB are refused with 413', async () => {
    const user = await signUp()
    const res = await api()
      .post('/api/projects')
      .set(user.auth)
      .send({ name: 'x'.repeat(2.1 * 1024 * 1024) })
      .expect(413)
    expect(errorOf(res).code).toBe('BODY_TOO_LARGE')
  })

  test('the furniture files are served with a week of caching', async () => {
    const res = await api().get('/static/furniture/models/loungeSofa.glb').expect(200)
    expect(res.headers['cache-control']).toBe('public, max-age=604800')
  })
})
