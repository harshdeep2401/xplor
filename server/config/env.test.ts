import { test } from 'vitest'
import assert from 'node:assert/strict'

const base = {
  DATABASE_URL: 'postgresql://test@localhost/test',
  JWT_SECRET: 'x'.repeat(40),
}

test('defaults fill in and blank values count as unset', async () => {
  const { loadEnv } = await import('./env')
  const env = loadEnv({ ...base, PORT: '', GLB_KEEP: '' })
  assert.equal(env.PORT, 5001)
  assert.equal(env.GLB_KEEP, 2)
  assert.equal(env.NODE_ENV, 'development')
  assert.ok(env.CORS_ORIGINS.includes('http://localhost:5173'))
})

test('values are converted and checked', async () => {
  const { loadEnv } = await import('./env')
  const env = loadEnv({
    ...base,
    PORT: '8080',
    CORS_ORIGINS: ' https://a.test , https://b.test ',
    FIREBASE_PRIVATE_KEY: 'line1\\nline2',
  })
  assert.equal(env.PORT, 8080)
  assert.deepEqual(env.CORS_ORIGINS, ['https://a.test', 'https://b.test'])
  assert.equal(env.FIREBASE_PRIVATE_KEY, 'line1\nline2')
  assert.throws(() => loadEnv({ ...base, PORT: 'abc' }), /PORT/)
  assert.throws(() => loadEnv({ ...base, FASTAPI_SECRET: 'short' }), /FASTAPI_SECRET/)
})

test('missing required values are named', async () => {
  const { loadEnv } = await import('./env')
  assert.throws(() => loadEnv({ JWT_SECRET: 'x' }), /DATABASE_URL is required/)
})

test('production demands strong secrets and no wildcard origin', async () => {
  const { loadEnv } = await import('./env')
  const prod = {
    ...base,
    NODE_ENV: 'production',
    FASTAPI_SECRET: 'f'.repeat(40),
    MAIL_DRIVER: 'resend',
    RESEND_API_KEY: 're_key',
    MAIL_FROM: 'XPLOR <no-reply@xplor.example>',
  }
  assert.doesNotThrow(() => loadEnv(prod))
  assert.throws(() => loadEnv({ ...prod, JWT_SECRET: 'short' }), /JWT_SECRET/)
  assert.throws(() => loadEnv({ ...prod, FASTAPI_SECRET: '' }), /FASTAPI_SECRET/)
  assert.throws(() => loadEnv({ ...prod, CORS_ORIGINS: '*' }), /CORS_ORIGINS/)
  // Reset links are secrets: production can't leave them in logs.
  assert.throws(() => loadEnv({ ...prod, MAIL_DRIVER: 'log' }), /MAIL_DRIVER/)
})

test('email: log by default; each driver names what it needs', async () => {
  const { loadEnv } = await import('./env')
  assert.equal(loadEnv(base).MAIL_DRIVER, 'log')
  assert.throws(() => loadEnv({ ...base, MAIL_DRIVER: 'file' }), /MAIL_OUTBOX_DIR/)
  assert.throws(() => loadEnv({ ...base, MAIL_DRIVER: 'resend' }), /RESEND_API_KEY/)
  assert.throws(() => loadEnv({ ...base, MAIL_DRIVER: 'resend', RESEND_API_KEY: 'k' }), /MAIL_FROM/)
  assert.equal(loadEnv(base).COOKIE_SAME_SITE, 'lax')
})

test('storage defaults to local disk; R2 needs all of its settings', async () => {
  const { loadEnv } = await import('./env')
  const env = loadEnv(base)
  assert.equal(env.STORAGE_DRIVER, 'local')
  assert.equal(env.SIGNED_URL_TTL_S, 3600)
  assert.throws(() => loadEnv({ ...base, STORAGE_DRIVER: 'r2' }), /R2_BUCKET_NAME/)
  assert.throws(() => loadEnv({ ...base, SIGNED_URL_TTL_S: '5' }), /SIGNED_URL_TTL_S/)
  const r2 = loadEnv({
    ...base,
    STORAGE_DRIVER: 'r2',
    R2_ENDPOINT_URL: 'https://acct.r2.cloudflarestorage.com',
    R2_ACCESS_KEY_ID: 'id',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET_NAME: 'xplor',
  })
  assert.equal(r2.STORAGE_DRIVER, 'r2')
})

test('rate limits count in memory by default; redis needs REDIS_URL', async () => {
  const { loadEnv } = await import('./env')
  assert.equal(loadEnv(base).RATE_LIMIT_STORE, 'memory')
  assert.throws(() => loadEnv({ ...base, RATE_LIMIT_STORE: 'redis' }), /REDIS_URL/)
  assert.throws(
    () => loadEnv({ ...base, RATE_LIMIT_STORE: 'redis', REDIS_URL: 'http://x' }),
    /REDIS_URL/,
  )
  const redis = loadEnv({ ...base, RATE_LIMIT_STORE: 'redis', REDIS_URL: 'rediss://h:6379' })
  assert.equal(redis.REDIS_URL, 'rediss://h:6379')
})

test('error tracking is off without a DSN; its environment defaults to NODE_ENV', async () => {
  const { loadEnv } = await import('./env')
  const env = loadEnv(base)
  assert.equal(env.SENTRY_DSN, undefined)
  assert.equal(env.SENTRY_ENVIRONMENT, 'development')
  assert.equal(loadEnv({ ...base, SENTRY_ENVIRONMENT: 'staging' }).SENTRY_ENVIRONMENT, 'staging')
  assert.throws(() => loadEnv({ ...base, SENTRY_DSN: 'not a url' }), /SENTRY_DSN/)
  assert.equal(env.AUDIT_RETENTION_DAYS, 90)
})

test('the AI editor model needs both its address and its name', async () => {
  const { loadEnv } = await import('./env')
  assert.equal(loadEnv(base).LLM_BASE_URL, undefined)
  const on = loadEnv({ ...base, LLM_BASE_URL: 'http://localhost:11434/v1', LLM_MODEL: 'qwen' })
  assert.equal(on.LLM_RESPONSE_FORMAT, 'json_schema')
  assert.equal(on.LLM_TIMEOUT_MS, 20_000)
  assert.throws(() => loadEnv({ ...base, LLM_BASE_URL: 'http://localhost:11434/v1' }), /LLM_MODEL/)
  assert.throws(() => loadEnv({ ...base, LLM_MODEL: 'qwen' }), /LLM_BASE_URL/)
})

test('the fallback model needs a main model, and its own address or key need its name', async () => {
  const { loadEnv } = await import('./env')
  const main = { ...base, LLM_BASE_URL: 'http://localhost:11434/v1', LLM_MODEL: 'qwen' }
  assert.equal(loadEnv({ ...main, LLM_FALLBACK_MODEL: 'gemma' }).LLM_FALLBACK_MODEL, 'gemma')
  assert.equal(loadEnv({ ...main, LLM_FALLBACK_BASE_URL: '' }).LLM_FALLBACK_BASE_URL, undefined)
  assert.throws(() => loadEnv({ ...base, LLM_FALLBACK_MODEL: 'gemma' }), /LLM_MODEL/)
  assert.throws(() => loadEnv({ ...main, LLM_FALLBACK_API_KEY: 'k' }), /LLM_FALLBACK_MODEL/)
  assert.throws(() => loadEnv({ ...main, LLM_FALLBACK_BASE_URL: 'not a url' }), /LLM_FALLBACK/)
})

test('the local model needs a main model, its address and name, and a reserve under the budget', async () => {
  const { loadEnv } = await import('./env')
  const main = { ...base, LLM_BASE_URL: 'https://gemini.test/v1', LLM_MODEL: 'lite' }
  const local = { LLM_LOCAL_BASE_URL: 'http://localhost:11434/v1', LLM_LOCAL_MODEL: 'gemma4:26b' }
  const on = loadEnv({ ...main, ...local, LLM_LOCAL_KEEP_ALIVE: '-1' })
  assert.equal(on.LLM_LOCAL_MODEL, 'gemma4:26b')
  assert.equal(on.LLM_LOCAL_KEEP_ALIVE, '-1')
  assert.equal(on.LLM_LOCAL_RESERVE_MS, 8000)
  assert.throws(() => loadEnv({ ...base, ...local }), /LLM_MODEL/)
  assert.throws(() => loadEnv({ ...main, LLM_LOCAL_MODEL: 'gemma4:26b' }), /LLM_LOCAL_BASE_URL/)
  assert.throws(() => loadEnv({ ...main, LLM_LOCAL_BASE_URL: 'http://pc/v1' }), /LLM_LOCAL_MODEL/)
  assert.throws(
    () => loadEnv({ ...main, ...local, LLM_TIMEOUT_MS: '8000', LLM_LOCAL_RESERVE_MS: '8000' }),
    /LLM_LOCAL_RESERVE_MS/,
  )
})
