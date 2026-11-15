import type { NextFunction, Request, Response } from 'express'
import { prisma } from '../config/db'
import { ForbiddenError, UnauthorizedError } from '../errors'
import { readSessionCookie, setSessionCookie } from '../services/sessionCookie'
import { RENEW_AFTER_SECONDS, signAppToken, verifyAppToken } from '../services/tokens'

// Requires the session cookie; sets req.user. Every failure is a 401 (thrown;
// the client signs the user out on it). A session older than a day is renewed
// on use, so people who keep working stay signed in and idle ones drop out
// after 7 days.
export const protect = async (req: Request, res: Response, next: NextFunction) => {
  const token = readSessionCookie(req)
  if (!token) throw new UnauthorizedError('Please sign in to continue.', 'NO_TOKEN')

  const payload = verifyAppToken(token)
  if (!payload) {
    throw new UnauthorizedError('Your session has expired. Please sign in again.', 'INVALID_TOKEN')
  }

  const [user, revoked] = await Promise.all([
    prisma.user.findUnique({
      where: { id: payload.id },
      select: {
        id: true,
        name: true,
        email: true,
        profileImage: true,
        role: true,
        tokenVersion: true,
      },
    }),
    prisma.revokedSession.findUnique({ where: { id: payload.jti } }),
  ])
  if (!user) throw new UnauthorizedError('Your account no longer exists.', 'USER_NOT_FOUND')
  if (revoked || user.tokenVersion !== payload.tv) {
    throw new UnauthorizedError('You have been signed out. Please sign in again.', 'SESSION_ENDED')
  }

  const { tokenVersion, role, ...rest } = user
  req.user = { ...rest, role: role === 'admin' ? 'admin' : 'user' }
  req.session = { id: payload.jti, expiresAt: new Date(payload.exp * 1000) }

  if (Date.now() / 1000 - payload.iat > RENEW_AFTER_SECONDS) {
    setSessionCookie(res, signAppToken({ id: user.id, email: user.email, tokenVersion }))
  }
  next()
}

// After `protect`: administrators only.
export const requireAdmin = (req: Request, _res: Response, next: NextFunction) => {
  if (req.user?.role !== 'admin') {
    throw new ForbiddenError('Only administrators can see this.', 'ADMIN_ONLY')
  }
  next()
}
