import type { CookieOptions, Request, Response } from 'express'
import { env } from '../config/env'
import { SESSION_SECONDS } from './tokens'

// The session lives in an httpOnly cookie: page scripts (and so any injected
// script) can never read it. SameSite stops other sites sending it
// (COOKIE_SAME_SITE); Secure keeps it off plain HTTP outside development.
export const SESSION_COOKIE = 'xplor_session'

const options = (): CookieOptions => ({
  httpOnly: true,
  sameSite: env.COOKIE_SAME_SITE,
  secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
  path: '/',
})

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...options(), maxAge: SESSION_SECONDS * 1000 })
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, options())
}

export function readSessionCookie(req: Request): string {
  const value: unknown = req.cookies?.[SESSION_COOKIE]
  return typeof value === 'string' ? value : ''
}
