import { describe, expect, test, vi } from 'vitest'
import { prisma } from '../../config/db'
import { purgeAuditLog, recordAudit } from '../../services/audit'
import { api, signUp } from './helpers'
import { tokenFromLastMail } from './mail'

// Google sign-in goes through Firebase; a fake verifier stands in.
const verifyIdToken = vi.fn()
vi.mock('../../config/firebaseAdmin', () => ({ firebaseAuth: () => ({ verifyIdToken }) }))

const UA = 'audit-test-browser/1.0'

// The trail, oldest first, as comparable plain objects.
async function trail() {
  const rows = await prisma.auditLog.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  return rows.map((r) => ({ action: r.action, userId: r.userId, metadata: r.metadata }))
}

describe('audit trail of security events', () => {
  test('sign-up, sign-in, failed sign-ins and sign-out are recorded, without emails', async () => {
    const user = await signUp()
    await api()
      .post('/api/auth/login')
      .set('User-Agent', UA)
      .send({ email: user.email, password: 'Wrong1Pass' })
      .expect(401)
    await api()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.test', password: 'Wrong1Pass' })
      .expect(401)
    const ok = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)
    await api()
      .post('/api/auth/logout')
      .set('Cookie', ok.headers['set-cookie'][0].split(';')[0])
      .expect(200)

    expect(await trail()).toEqual([
      { action: 'auth.register', userId: user.id, metadata: null },
      { action: 'auth.login_failed', userId: user.id, metadata: { reason: 'wrong_password' } },
      { action: 'auth.login_failed', userId: null, metadata: { reason: 'unknown_email' } },
      { action: 'auth.login', userId: user.id, metadata: null },
      { action: 'auth.logout', userId: user.id, metadata: null },
    ])

    const failed = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.login_failed', userId: user.id },
    })
    expect(failed.userAgent).toBe(UA)
    expect(failed.ipAddress).toMatch(/127\.0\.0\.1|::1/)
    // Nothing in the trail holds an email address.
    const all = JSON.stringify(await prisma.auditLog.findMany())
    expect(all).not.toContain('@example.test')
  })

  test('Google sign-in records whether it created the account', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'g-1', email: 'g@example.test', email_verified: true })
    await api().post('/api/auth/google-login').send({ token: 't' }).expect(200)
    await api().post('/api/auth/google-login').send({ token: 't' }).expect(200)
    expect((await trail()).map((e) => e.metadata)).toEqual([
      { newAccount: true },
      { newAccount: false },
    ])
  })

  test('password reset (requested and done), email confirmation and account deletion', async () => {
    const user = await signUp()
    const verify = tokenFromLastMail(user.email)
    await api().post('/api/auth/verify-email').send({ token: verify }).expect(200)

    await api().post('/api/auth/forgot-password').send({ email: user.email }).expect(200)
    // Unknown emails get the same answer and leave no trace.
    await api().post('/api/auth/forgot-password').send({ email: 'x@example.test' }).expect(200)
    const reset = tokenFromLastMail(user.email)
    await api()
      .post('/api/auth/reset-password')
      .send({ token: reset, password: 'Brand1New' })
      .expect(200)

    const signedIn = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Brand1New' })
      .expect(200)
    await api()
      .delete('/api/auth/account')
      .set('Cookie', signedIn.headers['set-cookie'][0].split(';')[0])
      .send({ email: user.email, password: 'Brand1New' })
      .expect(200)

    expect(await trail()).toEqual([
      // The user is gone: their earlier rows stay, detached (userId null).
      { action: 'auth.register', userId: null, metadata: null },
      { action: 'auth.email_verified', userId: null, metadata: null },
      { action: 'auth.password_reset_requested', userId: null, metadata: null },
      { action: 'auth.password_reset', userId: null, metadata: null },
      { action: 'auth.login', userId: null, metadata: null },
      { action: 'account.deleted', userId: null, metadata: { deletedUserId: user.id } },
    ])
  })

  test('a failure to write never breaks the request', async () => {
    const spy = vi.spyOn(prisma.auditLog, 'create').mockRejectedValueOnce(new Error('db down'))
    await expect(
      recordAudit(null, { action: 'user.role_changed', userId: null }),
    ).resolves.toBeUndefined()
    spy.mockRestore()
  })

  test('old rows are purged after the retention period', async () => {
    const user = await signUp()
    const old = new Date(Date.now() - 100 * 24 * 3600 * 1000)
    await prisma.auditLog.create({
      data: { action: 'auth.login', userId: user.id, createdAt: old },
    })
    expect(await purgeAuditLog(90)).toBe(1)
    expect((await trail()).map((e) => e.action)).toEqual(['auth.register'])
  })
})
