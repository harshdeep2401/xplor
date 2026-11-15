import fs from 'fs'
import path from 'path'
import { describe, expect, test } from 'vitest'
import { env } from '../../config/env'
import { prisma } from '../../config/db'
import { glbKey, floorPlanKey, projectFileKey, putObject } from '../../services/storage'
import { api, createProject, errorOf, signUp } from './helpers'
import { outbox, tokenFromLastMail } from './mail'

const stored = (key: string) => fs.existsSync(path.join(env.UPLOAD_DIR, key))
const keyOf = (ref: string) => ref.replace('/uploads/', '')

describe('password reset', () => {
  test('the emailed link sets a new password once, and signs the account out everywhere', async () => {
    const user = await signUp()
    outbox.length = 0

    const asked = await api()
      .post('/api/auth/forgot-password')
      .send({ email: user.email })
      .expect(200)
    expect(outbox).toHaveLength(1)
    expect(outbox[0].subject).toMatch(/Reset/)
    const token = tokenFromLastMail(user.email)

    // Only a hash is stored.
    const row = await prisma.authToken.findFirstOrThrow({
      where: { userId: user.id, type: 'password_reset' },
    })
    expect(row.tokenHash).not.toContain(token)
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000)
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60_000)

    await api().post('/api/auth/reset-password').send({ token, password: 'Brand1New' }).expect(200)

    // The old password and the old session are gone; the new password works.
    await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(401)
    const ended = await api().get('/api/auth/me').set(user.auth).expect(401)
    expect(errorOf(ended).code).toBe('SESSION_ENDED')
    const login = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Brand1New' })
      .expect(200)
    // Reading the mail proved the address is theirs.
    expect(login.body.user.emailVerified).toBe(true)

    // The link works only once.
    const again = await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'Another1Pass' })
      .expect(400)
    expect(errorOf(again).code).toBe('INVALID_EMAIL_LINK')
    expect(asked.body.message).toMatch(/If that email has an account/)
  })

  test('an unknown email gets the same answer and no email is sent', async () => {
    const known = await signUp()
    const a = await api().post('/api/auth/forgot-password').send({ email: known.email }).expect(200)
    outbox.length = 0
    const b = await api()
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.test' })
      .expect(200)
    expect(b.body).toEqual(a.body)
    expect(outbox).toHaveLength(0)
  })

  test('a new request cancels the earlier link; expired and made-up tokens fail', async () => {
    const user = await signUp()
    await api().post('/api/auth/forgot-password').send({ email: user.email }).expect(200)
    const first = tokenFromLastMail(user.email)
    await api().post('/api/auth/forgot-password').send({ email: user.email }).expect(200)
    const second = tokenFromLastMail(user.email)
    expect(second).not.toBe(first)

    const body = (token: string) => ({ token, password: 'Brand1New' })
    await api().post('/api/auth/reset-password').send(body(first)).expect(400)
    await api()
      .post('/api/auth/reset-password')
      .send(body('x'.repeat(43)))
      .expect(400)

    await prisma.authToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    const expired = await api().post('/api/auth/reset-password').send(body(second)).expect(400)
    expect(errorOf(expired).code).toBe('INVALID_EMAIL_LINK')
  })

  test('a verification link cannot reset a password (tokens are typed)', async () => {
    const user = await signUp()
    const verifyToken = tokenFromLastMail(user.email)
    await api()
      .post('/api/auth/reset-password')
      .send({ token: verifyToken, password: 'Brand1New' })
      .expect(400)
    await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)
  })

  test('the new password follows the sign-up rules', async () => {
    const user = await signUp()
    await api().post('/api/auth/forgot-password').send({ email: user.email }).expect(200)
    const token = tokenFromLastMail(user.email)
    const res = await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'lowercase' })
      .expect(400)
    expect(errorOf(res).code).toBe('VALIDATION_FAILED')
    // The failed attempt did not use the link up.
    await api().post('/api/auth/reset-password').send({ token, password: 'Brand1New' }).expect(200)
  })
})

describe('email verification', () => {
  test('the link confirms the address, even from another browser', async () => {
    const user = await signUp()
    expect((await api().get('/api/auth/me').set(user.auth)).body.user.emailVerified).toBe(false)
    const token = tokenFromLastMail(user.email)

    await api().post('/api/auth/verify-email').send({ token }).expect(200)
    expect((await api().get('/api/auth/me').set(user.auth)).body.user.emailVerified).toBe(true)

    const again = await api().post('/api/auth/verify-email').send({ token }).expect(400)
    expect(errorOf(again).code).toBe('INVALID_EMAIL_LINK')
  })

  test('can be sent again until confirmed', async () => {
    const user = await signUp()
    outbox.length = 0
    await api().post('/api/auth/send-verification').set(user.auth).expect(200)
    expect(outbox).toHaveLength(1)

    await api()
      .post('/api/auth/verify-email')
      .send({ token: tokenFromLastMail(user.email) })
    const res = await api().post('/api/auth/send-verification').set(user.auth).expect(409)
    expect(errorOf(res).code).toBe('ALREADY_VERIFIED')
    await api().post('/api/auth/send-verification').expect(401)
  })

  test('a password-reset link cannot confirm an address', async () => {
    const user = await signUp()
    await api().post('/api/auth/forgot-password').send({ email: user.email }).expect(200)
    await api()
      .post('/api/auth/verify-email')
      .send({ token: tokenFromLastMail(user.email) })
      .expect(400)
  })
})

describe('DELETE /api/auth/account', () => {
  test('removes the user, their projects, jobs and stored files, and ends the session', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const other = await signUp('Other')
    const otherProject = await createProject(other)

    const ref = await putObject({ key: floorPlanKey(user.id, 'plan.png'), body: Buffer.from('a') })
    const glb = await putObject({ key: glbKey(projectId), body: Buffer.from('b') })
    const model = await putObject({
      key: projectFileKey(projectId, 'chair.glb'),
      body: Buffer.from('c'),
    })
    const theirs = await putObject({
      key: floorPlanKey(other.id, 'plan.png'),
      body: Buffer.from('d'),
    })
    const theirGlb = await putObject({ key: glbKey(otherProject), body: Buffer.from('e') })
    await prisma.job.create({
      data: { userId: user.id, projectId, jobType: 'floor-plan-detection' },
    })

    const res = await api()
      .delete('/api/auth/account')
      .set(user.auth)
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)
    expect(([] as string[]).concat(res.headers['set-cookie'])[0]).toMatch(/^xplor_session=;/)

    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull()
    expect(await prisma.project.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.job.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.authToken.count({ where: { userId: user.id } })).toBe(0)
    expect([ref, glb, model].map((r) => stored(keyOf(r)))).toEqual([false, false, false])

    // Nobody else's data is touched.
    expect([theirs, theirGlb].map((r) => stored(keyOf(r)))).toEqual([true, true])
    expect(await prisma.project.count({ where: { userId: other.id } })).toBe(1)
    await api().get('/api/projects').set(other.auth).expect(200)

    // The old session is dead, and the email can sign up again.
    await api().get('/api/auth/me').set(user.auth).expect(401)
    await api()
      .post('/api/auth/register')
      .send({ name: 'Again', email: user.email, password: 'Testing123' })
      .expect(201)
  })

  test('needs the right email and password; a refusal does not sign the user out', async () => {
    const user = await signUp()
    const wrongEmail = await api()
      .delete('/api/auth/account')
      .set(user.auth)
      .send({ email: 'someone@else.test', password: 'Testing123' })
      .expect(403)
    expect(errorOf(wrongEmail).code).toBe('CONFIRMATION_MISMATCH')

    const wrongPassword = await api()
      .delete('/api/auth/account')
      .set(user.auth)
      .send({ email: user.email, password: 'Wrong1234' })
      .expect(403)
    expect(errorOf(wrongPassword).code).toBe('INVALID_PASSWORD')
    await api().delete('/api/auth/account').set(user.auth).send({ email: user.email }).expect(403)

    await api().get('/api/auth/me').set(user.auth).expect(200)
    await api().delete('/api/auth/account').send({ email: user.email }).expect(401)
  })

  test('a Google-only account confirms with its email alone', async () => {
    const google = await prisma.user.create({
      data: { name: 'G', email: 'g2@example.test', password: null, authProvider: 'google' },
    })
    const { signAppToken } = await import('../../services/tokens')
    const cookie = { Cookie: `xplor_session=${signAppToken({ ...google })}` }
    await api().delete('/api/auth/account').set(cookie).send({ email: google.email }).expect(200)
    expect(await prisma.user.count()).toBe(0)
  })
})
