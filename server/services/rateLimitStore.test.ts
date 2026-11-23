import express from 'express'
import request from 'supertest'
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest'
import { MemoryStore, type Store } from 'express-rate-limit'
import { env } from '../config/env'
import { createLimiter } from '../middleware/security'
import { errorHandler } from '../middleware/errorHandler'
import {
  closeRateLimitStore,
  FallbackStore,
  limiterStore,
  rateLimitStoreReady,
} from './rateLimitStore'

// Tests run with RATE_LIMIT=off; these switch it on for themselves.
const mutableEnv = env as { RATE_LIMIT: 'on' | 'off' }
beforeEach(() => {
  mutableEnv.RATE_LIMIT = 'on'
})
afterEach(() => {
  mutableEnv.RATE_LIMIT = 'off'
})
afterAll(closeRateLimitStore)

function appWith(store: Store | undefined, limit = 2, name = 'test') {
  const app = express()
  app.use(createLimiter({ name, what: 'tries', limit, windowMs: 60_000, store }))
  app.get('/ok', (_req, res) => {
    res.json({ ok: true })
  })
  app.use(errorHandler)
  return app
}

// A shared store that is down: every call fails, or never answers.
function brokenStore(mode: 'fail' | 'hang'): Store {
  const broken = () =>
    mode === 'fail' ? Promise.reject(new Error('ECONNREFUSED')) : new Promise<never>(() => {})
  return {
    init: () => {
      void broken().catch(() => {})
      throw new Error('no scripts')
    },
    get: broken,
    increment: broken,
    decrement: broken,
    resetKey: broken,
  }
}

describe('limiterStore', () => {
  test('memory (the default): no store, express-rate-limit counts in this process', () => {
    expect(limiterStore('api', { RATE_LIMIT_STORE: 'memory', REDIS_URL: undefined })).toBe(
      undefined,
    )
  })

  test('redis: a fallback store named after the limiter', () => {
    const store = limiterStore('auth', {
      RATE_LIMIT_STORE: 'redis',
      REDIS_URL: 'redis://127.0.0.1:1',
    })
    expect(store).toBeInstanceOf(FallbackStore)
    expect((store as FallbackStore).name).toBe('auth')
    expect(store?.localKeys).toBe(false)
  })
})

describe('FallbackStore', () => {
  test('uses the shared store while it answers', async () => {
    const shared = new MemoryStore()
    const app = appWith(new FallbackStore(shared, 'test'))
    await request(app).get('/ok').expect(200)
    await request(app).get('/ok').expect(200)
    await request(app).get('/ok').expect(429)
    // The shared store holds the count: a second "process" with the same store is blocked too.
    await request(appWith(new FallbackStore(shared, 'test')))
      .get('/ok')
      .expect(429)
  })

  test.each(['fail', 'hang'] as const)(
    'shared store that %ss: limits still apply, counted in memory',
    async (mode) => {
      const app = appWith(new FallbackStore(brokenStore(mode), 'test', 20))
      const started = Date.now()
      await request(app).get('/ok').expect(200)
      await request(app).get('/ok').expect(200)
      await request(app).get('/ok').expect(429)
      // Never stuck waiting for the shared store.
      expect(Date.now() - started).toBeLessThan(2000)
    },
  )

  test('decrement and resetKey fall back too', async () => {
    const store = new FallbackStore(brokenStore('fail'), 'test', 20)
    store.init({ windowMs: 60_000 } as never)
    await store.increment('k')
    await store.increment('k')
    await store.decrement('k')
    expect((await store.get('k'))?.totalHits).toBe(1)
    await store.resetKey('k')
    expect(await store.get('k')).toBeUndefined()
  })

  test('a real Redis that is unreachable: requests are answered at once and still limited', async () => {
    const store = limiterStore('unreachable', {
      RATE_LIMIT_STORE: 'redis',
      REDIS_URL: 'redis://127.0.0.1:1',
    })
    const app = appWith(store)
    const started = Date.now()
    await request(app).get('/ok').expect(200)
    await request(app).get('/ok').expect(200)
    await request(app).get('/ok').expect(429)
    expect(Date.now() - started).toBeLessThan(3000)
  })
})

// Against a real Redis when one is configured (TEST_REDIS_URL, e.g. a throwaway
// container: docker run --rm -d -p 6390:6379 redis:7-alpine →
// TEST_REDIS_URL=redis://127.0.0.1:6390).
const redisUrl = process.env.TEST_REDIS_URL
describe.skipIf(!redisUrl)('Redis store (TEST_REDIS_URL)', () => {
  const config = { RATE_LIMIT_STORE: 'redis' as const, REDIS_URL: redisUrl }

  test('two server processes share one count', async () => {
    const name = `shared-${Date.now()}`
    // Separate limiters and stores, as two processes would have; one Redis.
    const first = appWith(limiterStore(name, config), 3, name)
    const second = appWith(limiterStore(name, config), 3, name)
    await rateLimitStoreReady(redisUrl as string)
    await request(first).get('/ok').expect(200)
    await request(second).get('/ok').expect(200)
    await request(first).get('/ok').expect(200)
    const blocked = await request(second).get('/ok').expect(429)
    expect(blocked.body.code).toBe('RATE_LIMITED')
  })

  test('each limiter has its own keys', async () => {
    const stamp = Date.now()
    const a = appWith(limiterStore(`a-${stamp}`, config), 1, `a-${stamp}`)
    const b = appWith(limiterStore(`b-${stamp}`, config), 1, `b-${stamp}`)
    await rateLimitStoreReady(redisUrl as string)
    await request(a).get('/ok').expect(200)
    await request(b).get('/ok').expect(200)
    await request(a).get('/ok').expect(429)
  })
})
