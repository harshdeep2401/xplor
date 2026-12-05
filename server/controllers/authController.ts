import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { prisma } from '../config/db'
import { firebaseAuth } from '../config/firebaseAdmin'
import { logger } from '../config/logger'
import { signAppToken, verifyAppToken } from '../services/tokens'
import { clearSessionCookie, readSessionCookie, setSessionCookie } from '../services/sessionCookie'
import { reportMailFailure, sendVerificationEmail } from '../services/accountEmails'
import { recordAudit } from '../services/audit'
import {
  BadRequestError,
  ConflictError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../errors'
import type { GoogleLoginBody, LoginBody, RegisterBody } from '../schemas/auth'

// Bodies are checked by schemas/auth.ts before these run; failures are thrown
// and answered by middleware/errorHandler.ts.

// bcrypt work factor: ~250 ms per hash on a typical server. Older hashes (10)
// keep working; the cost is stored inside each hash.
const BCRYPT_ROUNDS = 12
// Compared against when the email is unknown, so a wrong email takes as long
// as a wrong password and response times don't reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS)

// The user fields sent to the client after signing in.
const publicUser = (user: {
  id: string
  name: string
  email: string
  profileImage?: string | null
  role: string
  emailVerifiedAt: Date | null
}) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  profileImage: user.profileImage,
  role: user.role === 'admin' ? 'admin' : 'user',
  emailVerified: user.emailVerifiedAt !== null,
})

// Sign the user in: the session token goes into an httpOnly cookie, never into
// the response body, so page scripts can't read it.
const startSession = (
  res: Response,
  status: number,
  message: string,
  user: Parameters<typeof publicUser>[0] & { tokenVersion: number },
) => {
  setSessionCookie(res, signAppToken(user))
  res.status(status).json({ message, user: publicUser(user) })
}

// POST /api/auth/register
const registerUser = async (req: Request<object, unknown, RegisterBody>, res: Response) => {
  const { name, email, countryCode, phone, password } = req.body

  const existingUser = await prisma.user.findUnique({ where: { email } })
  if (existingUser) {
    throw new ConflictError('An account with this email already exists.', 'EMAIL_TAKEN')
  }

  const user = await prisma.user.create({
    data: {
      name,
      email,
      countryCode,
      phone,
      password: await bcrypt.hash(password, BCRYPT_ROUNDS),
      authProvider: 'local',
    },
  })
  await recordAudit(req, { action: 'auth.register', userId: user.id })

  // A failed email must not fail the sign-up: the account page can send it again.
  await sendVerificationEmail(user).catch((err: unknown) =>
    reportMailFailure(err, user.id, 'Could not send the verification email'),
  )

  startSession(res, 201, 'Account created successfully', user)
}

// POST /api/auth/google-login  Body: { token } (a Firebase ID token)
const googleLogin = async (req: Request<object, unknown, GoogleLoginBody>, res: Response) => {
  let auth
  try {
    auth = firebaseAuth()
  } catch (err) {
    // The reason (missing setting, unreadable private key...) for whoever runs
    // the server; the key itself never appears in these messages.
    logger.error(
      { reason: err instanceof Error ? err.message : String(err) },
      'Google sign-in is not configured correctly (FIREBASE_* settings)',
    )
    throw new ServiceUnavailableError(
      'Google sign-in is not available right now. Sign in with your email instead.',
      'GOOGLE_SIGN_IN_UNAVAILABLE',
    )
  }

  let decodedToken
  try {
    decodedToken = await auth.verifyIdToken(req.body.token)
  } catch {
    throw new UnauthorizedError('Google sign-in failed. Please try again.', 'INVALID_GOOGLE_TOKEN')
  }

  const { uid, email, name, picture } = decodedToken
  if (!email) {
    throw new BadRequestError(
      'Your Google account has no email address we can use.',
      'GOOGLE_EMAIL_MISSING',
    )
  }

  let user = await prisma.user.findUnique({ where: { email } })
  const newAccount = !user

  if (!user) {
    user = await prisma.user.create({
      data: {
        name: typeof name === 'string' && name ? name : email,
        email,
        googleId: uid,
        profileImage: picture,
        authProvider: 'google',
        emailVerifiedAt: decodedToken.email_verified ? new Date() : null,
      },
    })
  } else {
    const updates: {
      emailVerifiedAt?: Date
      googleId?: string
      profileImage?: string
      name?: string
      authProvider?: string
    } = {}
    if (!user.emailVerifiedAt && decodedToken.email_verified) updates.emailVerifiedAt = new Date()
    if (!user.googleId) updates.googleId = uid
    if (!user.profileImage && picture) updates.profileImage = picture
    if (!user.name && typeof name === 'string' && name) updates.name = name

    if (Object.keys(updates).length > 0 || user.authProvider !== 'google') {
      updates.authProvider = user.password ? 'local-google' : 'google'
      user = await prisma.user.update({ where: { id: user.id }, data: updates })
    }
  }

  await recordAudit(req, { action: 'auth.google_login', userId: user.id, metadata: { newAccount } })
  startSession(res, 200, 'Google login successful', user)
}

// POST /api/auth/login
// A wrong email and a wrong password get the same answer, so the login form
// can't be used to find out who has an account.
const loginUser = async (req: Request<object, unknown, LoginBody>, res: Response) => {
  const { email, password } = req.body
  const invalid = () => new UnauthorizedError('Incorrect email or password.', 'INVALID_CREDENTIALS')

  // Failures are audited without the email typed: it may not be anyone's.
  const failed = (userId: string | null, reason: string) =>
    recordAudit(req, { action: 'auth.login_failed', userId, metadata: { reason } })

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH)
    await failed(null, 'unknown_email')
    throw invalid()
  }
  if (!user.password) {
    await failed(user.id, 'google_account')
    throw new BadRequestError(
      'This account uses Google sign-in. Continue with Google instead.',
      'USE_GOOGLE_SIGN_IN',
    )
  }
  if (!(await bcrypt.compare(password, user.password))) {
    await failed(user.id, 'wrong_password')
    throw invalid()
  }

  await recordAudit(req, { action: 'auth.login', userId: user.id })
  startSession(res, 200, 'Login successful', user)
}

// POST /api/auth/logout
// Ends this session on the server (its token is revoked until it would have
// expired anyway) and clears the cookie. Works signed out too.
const logoutUser = async (req: Request, res: Response) => {
  const token = readSessionCookie(req)
  const payload = token ? verifyAppToken(token) : null
  if (payload) {
    await prisma.revokedSession.upsert({
      where: { id: payload.jti },
      create: { id: payload.jti, expiresAt: new Date(payload.exp * 1000) },
      update: {},
    })
    // Revocations of tokens that have expired anyway are no longer needed.
    await prisma.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })
    await recordAudit(req, { action: 'auth.logout', userId: payload.id })
  }
  clearSessionCookie(res)
  res.status(200).json({ message: 'Signed out' })
}

// GET /api/auth/me: who the session belongs to.
const getMe = async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user?.id } })
  res.status(200).json({ user: publicUser(user) })
}

export { registerUser, googleLogin, loginUser, logoutUser, getMe }
