import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env'

// The app's session tokens (JWT, HS256, 7 days), signed with JWT_SECRET and kept
// in an httpOnly cookie (services/sessionCookie.ts). Verification accepts only
// HS256, so a token can't pick a weaker algorithm.
const ALGORITHM = 'HS256'
export const SESSION_SECONDS = 7 * 24 * 3600
// Active users are re-issued a token once theirs is this old (sliding session).
export const RENEW_AFTER_SECONDS = 24 * 3600

export interface AppTokenPayload {
  id: string
  email: string
  // The user's tokenVersion when issued; a later version revokes the token.
  tv: number
  // Unique per token: what signing out revokes.
  jti: string
  iat: number
  exp: number
}

export interface TokenUser {
  id: string
  email: string
  tokenVersion: number
}

export function signAppToken(user: TokenUser): string {
  return jwt.sign({ id: user.id, email: user.email, tv: user.tokenVersion }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: SESSION_SECONDS,
    jwtid: crypto.randomUUID(),
  })
}

// The token's payload, or null if it's forged, expired or malformed.
export function verifyAppToken(token: string): AppTokenPayload | null {
  try {
    const p: unknown = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] })
    if (typeof p !== 'object' || p === null) return null
    const { id, email, tv, jti, iat, exp } = p as Record<string, unknown>
    if (typeof id !== 'string' || typeof jti !== 'string') return null
    if (typeof iat !== 'number' || typeof exp !== 'number' || typeof tv !== 'number') return null
    return { id, email: typeof email === 'string' ? email : '', tv, jti, iat, exp }
  } catch {
    return null
  }
}
