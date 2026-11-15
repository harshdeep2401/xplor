import { describe, expect, test, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { prisma } from '../../config/db'
import { setMailer } from '../../services/mailer'
import { api, errorOf, sessionCookie, signUp } from './helpers'
import { outbox } from './mail'

// Google sign-in goes through Firebase; tests replace it with a fake verifier.
const verifyIdToken = vi.fn()
let firebaseConfigured = true
vi.mock('../../config/firebaseAdmin', () => ({
  firebaseAuth: () => {
    if (!firebaseConfigured) throw new Error('not configured')
    return { verifyIdToken }
  },
}))

const cookie = (token: string) => ({ Cookie: `xplor_session=${token}` })

describe('POST /api/auth/register', () => {
  test('creates the account, hashes the password and signs in with an httpOnly cookie', async () => {
    const res = await api()
      .post('/api/auth/register')
      .send({ name: '  Ada  ', email: 'ada@example.test', password: 'Testing123', phone: '123' })
      .expect(201)

    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Ada',
      email: 'ada@example.test',
      profileImage: '',
      role: 'user',
      emailVerified: false,
    })
    // The session is in the cookie, never in the body (page scripts can't read it).
    expect(res.body.token).toBeUndefined()
    const set = ([] as string[]).concat(res.headers['set-cookie'])[0]
    expect(set).toMatch(/^xplor_session=[^;]+/)
    expect(set).toMatch(/HttpOnly/i)
    expect(set).toMatch(/SameSite=Lax/i)
    expect(set).toMatch(/Max-Age=604800/)

    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'ada@example.test' } })
    expect(stored.password).not.toBe('Testing123')
    expect(await bcrypt.compare('Testing123', stored.password!)).toBe(true)
    expect(stored.authProvider).toBe('local')

    await api().get('/api/projects').set(sessionCookie(res)).expect(200)

    // A confirmation link was emailed.
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({
      to: 'ada@example.test',
      subject: expect.stringMatching(/Confirm/),
    })
  })

  test('a mail failure does not fail the sign-up', async () => {
    setMailer({
      send: async () => {
        throw new Error('mail down')
      },
    })
    try {
      await api()
        .post('/api/auth/register')
        .send({ name: 'Ada', email: 'mailfail@example.test', password: 'Testing123' })
        .expect(201)
    } finally {
      setMailer({ send: async (m) => void outbox.push(m) })
    }
  })

  test('refuses a second account with the same email', async () => {
    const user = await signUp()
    const res = await api()
      .post('/api/auth/register')
      .send({ name: 'Copy', email: user.email, password: 'Testing123' })
      .expect(409)
    expect(errorOf(res).code).toBe('EMAIL_TAKEN')
  })

  test('validates the form, reporting the first problem as the message', async () => {
    const res = await api()
      .post('/api/auth/register')
      .send({ name: 'Ada', email: 'ada@example.test', password: 'lowercase1' })
      .expect(400)
    expect(errorOf(res)).toEqual({
      code: 'VALIDATION_FAILED',
      message:
        'Password must be at least 6 characters long and contain at least one capital letter.',
    })
    expect(res.body.details).toEqual([
      { path: 'body.password', message: expect.stringMatching(/capital letter/) },
    ])
    expect(await prisma.user.count()).toBe(0)
  })
})

describe('POST /api/auth/login', () => {
  test('signs in with the right password', async () => {
    const user = await signUp('Bea')
    const res = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)
    expect(res.body.user.name).toBe('Bea')
    expect(res.body.token).toBeUndefined()
    const token = sessionCookie(res).Cookie.split('=')[1]
    expect(jwt.decode(token)).toMatchObject({ id: user.id, email: user.email, tv: 0 })
  })

  test('a wrong password and an unknown email get the same answer', async () => {
    const user = await signUp()
    const wrong = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Wrong1234' })
      .expect(401)
    const unknown = await api()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.test', password: 'Wrong1234' })
      .expect(401)
    expect(errorOf(wrong)).toEqual(errorOf(unknown))
    expect(errorOf(wrong).code).toBe('INVALID_CREDENTIALS')
    expect(wrong.headers['set-cookie']).toBeUndefined()
  })

  test('a Google-only account is pointed at Google sign-in', async () => {
    await prisma.user.create({
      data: { name: 'G', email: 'g@example.test', password: null, authProvider: 'google' },
    })
    const res = await api()
      .post('/api/auth/login')
      .send({ email: 'g@example.test', password: 'Whatever1' })
      .expect(400)
    expect(errorOf(res).code).toBe('USE_GOOGLE_SIGN_IN')
  })
})

describe('POST /api/auth/google-login', () => {
  test('creates a user on first sign-in', async () => {
    firebaseConfigured = true
    verifyIdToken.mockResolvedValueOnce({
      uid: 'g-1',
      email: 'new@example.test',
      name: 'New Person',
      picture: 'https://example.test/p.png',
      email_verified: true,
    })
    const res = await api()
      .post('/api/auth/google-login')
      .send({ token: 'firebase-token' })
      .expect(200)
    expect(verifyIdToken).toHaveBeenCalledWith('firebase-token')
    expect(res.body.user).toMatchObject({
      name: 'New Person',
      email: 'new@example.test',
      emailVerified: true,
    })
    expect(res.body.token).toBeUndefined()
    await api().get('/api/auth/me').set(sessionCookie(res)).expect(200)
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'new@example.test' } })
    expect(stored).toMatchObject({ googleId: 'g-1', authProvider: 'google' })
    expect(stored.emailVerifiedAt).not.toBeNull()
  })

  test('links Google to an existing email account', async () => {
    firebaseConfigured = true
    const user = await signUp('Linked')
    verifyIdToken.mockResolvedValueOnce({ uid: 'g-2', email: user.email, picture: 'pic' })
    await api().post('/api/auth/google-login').send({ token: 't' }).expect(200)
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(stored).toMatchObject({
      googleId: 'g-2',
      profileImage: 'pic',
      authProvider: 'local-google',
    })
    // Google did not vouch for the address here, so it stays unverified.
    expect(stored.emailVerifiedAt).toBeNull()
    // The email password keeps working.
    await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)
  })

  test('a rejected Google token is a 401', async () => {
    firebaseConfigured = true
    verifyIdToken.mockRejectedValueOnce(new Error('expired'))
    const res = await api().post('/api/auth/google-login').send({ token: 'bad' }).expect(401)
    expect(errorOf(res).code).toBe('INVALID_GOOGLE_TOKEN')
  })

  test('without Firebase configured, Google sign-in is unavailable (503)', async () => {
    firebaseConfigured = false
    const res = await api().post('/api/auth/google-login').send({ token: 't' }).expect(503)
    expect(errorOf(res).code).toBe('GOOGLE_SIGN_IN_UNAVAILABLE')
  })
})

describe('protected routes', () => {
  test('need the session cookie', async () => {
    const res = await api().get('/api/projects').expect(401)
    expect(errorOf(res).code).toBe('NO_TOKEN')
  })

  test('a bearer header is no longer a way in', async () => {
    const user = await signUp()
    await api()
      .get('/api/projects')
      .set({ Authorization: `Bearer ${user.token}` })
      .expect(401)
  })

  test('reject a forged, expired or orphaned token', async () => {
    const forged = jwt.sign({ id: 'x', email: 'x', tv: 0, jti: 'j' }, 'not-the-server-secret')
    const res = await api().get('/api/projects').set(cookie(forged)).expect(401)
    expect(errorOf(res).code).toBe('INVALID_TOKEN')

    const user = await signUp()
    const secret = process.env.JWT_SECRET!
    const claims = { id: user.id, email: user.email, tv: 0, jti: 'j2' }
    await api()
      .get('/api/projects')
      .set(cookie(jwt.sign(claims, secret, { expiresIn: -10 })))
      .expect(401)
    await api()
      .get('/api/projects')
      .set(cookie(jwt.sign({ email: user.email }, secret)))
      .expect(401)

    await prisma.user.delete({ where: { id: user.id } })
    const gone = await api().get('/api/projects').set(user.auth).expect(401)
    expect(errorOf(gone).code).toBe('USER_NOT_FOUND')
  })

  test('a token from before a sign-out-everywhere (tokenVersion) stops working', async () => {
    const user = await signUp()
    await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } })
    const res = await api().get('/api/projects').set(user.auth).expect(401)
    expect(errorOf(res).code).toBe('SESSION_ENDED')
  })

  test('a session older than a day is renewed; a fresh one is left alone', async () => {
    const user = await signUp()
    const fresh = await api().get('/api/projects').set(user.auth).expect(200)
    expect(fresh.headers['set-cookie']).toBeUndefined()

    const old = jwt.sign(
      { id: user.id, email: user.email, tv: 0, iat: Math.floor(Date.now() / 1000) - 2 * 86400 },
      process.env.JWT_SECRET!,
      { expiresIn: '5d', jwtid: 'old-session' },
    )
    const renewed = await api().get('/api/projects').set(cookie(old)).expect(200)
    const next = sessionCookie(renewed).Cookie.split('=')[1]
    expect(next).not.toBe(old)
    expect(jwt.decode(next)).toMatchObject({ id: user.id })
    await api().get('/api/projects').set(sessionCookie(renewed)).expect(200)
  })
})

describe('POST /api/auth/logout and GET /api/auth/me', () => {
  test('logout revokes this session on the server and clears the cookie', async () => {
    const user = await signUp()
    const other = await api()
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Testing123' })
      .expect(200)

    const res = await api().post('/api/auth/logout').set(user.auth).expect(200)
    expect(([] as string[]).concat(res.headers['set-cookie'])[0]).toMatch(
      /^xplor_session=;.*Expires=Thu, 01 Jan 1970/,
    )

    // The old cookie, replayed, no longer works...
    const replay = await api().get('/api/auth/me').set(user.auth).expect(401)
    expect(errorOf(replay).code).toBe('SESSION_ENDED')
    // ...but the other device stays signed in.
    await api().get('/api/auth/me').set(sessionCookie(other)).expect(200)
  })

  test('logout works when already signed out', async () => {
    await api().post('/api/auth/logout').expect(200)
  })

  test('me returns the signed-in user', async () => {
    const user = await signUp('Cy')
    const res = await api().get('/api/auth/me').set(user.auth).expect(200)
    expect(res.body.user).toMatchObject({ id: user.id, name: 'Cy', role: 'user' })
    await api().get('/api/auth/me').expect(401)
  })
})

describe('CSRF', () => {
  test('state-changing requests from another origin are refused, even with the cookie', async () => {
    const user = await signUp()
    const res = await api()
      .post('/api/projects')
      .set(user.auth)
      .set('Origin', 'https://evil.example')
      .send({ name: 'x' })
      .expect(403)
    expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST')
    await api()
      .post('/api/projects')
      .set(user.auth)
      .set('Origin', 'http://localhost:5173')
      .send({ name: 'x' })
      .expect(201)
  })
})

describe('roles', () => {
  test('system status is for administrators only', async () => {
    const user = await signUp()
    const denied = await api().get('/api/system/status').set(user.auth).expect(403)
    expect(errorOf(denied).code).toBe('ADMIN_ONLY')

    await prisma.user.update({ where: { id: user.id }, data: { role: 'admin' } })
    await api().get('/api/system/status').set(user.auth).expect(200)
    const me = await api().get('/api/auth/me').set(user.auth)
    expect(me.body.user.role).toBe('admin')

    await api().get('/api/system/status').expect(401)
  })
})
