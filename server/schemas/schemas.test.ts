import { test } from 'vitest'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { registerBody, loginBody } from './auth'
import { emptyHome } from '@xplor/home'
import { createProjectBody, saveDocumentBody, suggestionsBody } from './projects'
import { jobsQuery, updateJobStatusBody } from './jobs'
import { idParams } from './common'
import { validate } from '../middleware/validate'
import { errorBody, toAppError } from '../middleware/errorHandler'

const firstMessage = (r: { success: boolean; error?: z.ZodError }) => r.error?.issues[0]?.message

test('register: trims fields and enforces the password rule', () => {
  const ok = registerBody.safeParse({
    name: '  Ada ',
    email: ' ada@example.test ',
    password: 'Secret1',
  })
  assert.ok(ok.success)
  assert.equal(ok.data.name, 'Ada')
  assert.equal(ok.data.email, 'ada@example.test')

  const weak = registerBody.safeParse({
    name: 'Ada',
    email: 'ada@example.test',
    password: 'secret1',
  })
  assert.match(firstMessage(weak) ?? '', /capital letter/)
  const badEmail = registerBody.safeParse({ name: 'Ada', email: 'nope', password: 'Secret1' })
  assert.equal(firstMessage(badEmail), 'Please enter a valid email address.')
  const tooLong = registerBody.safeParse({
    name: 'Ada',
    email: 'ada@example.test',
    password: 'A'.repeat(73),
  })
  assert.match(firstMessage(tooLong) ?? '', /at most 72/)
})

test('login: missing fields get readable messages', () => {
  const r = loginBody.safeParse({ email: 'ada@example.test' })
  assert.equal(firstMessage(r), 'Please enter your password.')
  assert.equal(
    firstMessage(loginBody.safeParse(undefined)),
    'Invalid input: expected object, received undefined',
  )
})

test('createProject: defaults, rounding and type', () => {
  const r = createProjectBody.parse({ name: '   ', canvasWidth: 7.5 })
  assert.equal(r.name, 'Untitled Floor Plan')
  assert.equal(r.canvasWidth, 8)
  assert.equal(r.type, '2d')
  assert.equal(createProjectBody.safeParse({ type: 'vr' }).success, false)
  assert.equal(createProjectBody.safeParse({ canvasWidth: 0 }).success, false)
  assert.equal(createProjectBody.safeParse({ canvasWidth: '100' }).success, false)
})

test('document save / suggestions: a home-v1 and bounded numbers', () => {
  const home = emptyHome({ wallHeight: 2.7 })
  assert.ok(saveDocumentBody.safeParse({ document: home, version: 0 }).success)
  const bad = saveDocumentBody.safeParse({ document: { version: 'canvas-v2' }, version: 0 })
  assert.equal(bad.success, false)
  assert.match(firstMessage(bad) ?? '', /^must be a valid home-v1/)
  assert.ok(suggestionsBody.safeParse({ home, limit: 5 }).success)
  // The old scene-v1 body is gone.
  const old = suggestionsBody.safeParse({ scene: {}, limit: 50 })
  assert.equal(old.success, false)
  assert.equal(old.error?.issues.length, 2)
})

test('jobs: status enum and ids', () => {
  assert.ok(jobsQuery.safeParse({}).success)
  assert.equal(jobsQuery.safeParse({ status: 'done' }).success, false)
  assert.match(firstMessage(updateJobStatusBody.safeParse({})) ?? '', /^status must be one of/)
  assert.equal(idParams.safeParse({ id: 'cmwc2m47u0002viw4xqtu9m9b' }).success, true)
  assert.equal(idParams.safeParse({ id: "1' OR '1'='1" }).success, false)
})

test('validate(): replaces input with parsed values, or reports every problem', () => {
  type Req = Parameters<ReturnType<typeof validate>>[0]
  const mw = validate({ params: idParams, body: createProjectBody })
  // Runs the middleware and returns what it passed to next().
  const run = (req: Req) => {
    let passed: unknown = 'next() not called'
    mw(req, {} as never, (err?: unknown) => (passed = err))
    return passed
  }

  const req = { params: { id: 'abc' }, query: {}, body: { name: ' Plan ' } } as unknown as Req
  assert.equal(run(req), undefined)
  assert.equal((req.body as { name: string }).name, 'Plan')

  const failure = run({ params: { id: '!' }, query: {}, body: { type: 'x' } } as unknown as Req)
  if (!(failure instanceof z.ZodError)) throw new Error('expected a ZodError')
  const body = errorBody(toAppError(failure))
  assert.equal(body.code, 'VALIDATION_FAILED')
  assert.deepEqual(
    (body.details as { path: string }[]).map((d) => d.path),
    ['params.id', 'body.type'],
  )
})
