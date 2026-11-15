import crypto from 'crypto'
import { prisma } from '../config/db'

// Single-use tokens that travel by email (password reset, email verification).
// The token itself exists only in the email; the database keeps its SHA-256
// hash, so a leaked table yields no usable links. The tokens are 256 random
// bits, so a fast hash is enough (nothing to brute-force).

export type AuthTokenType = 'password_reset' | 'email_verify'

const LIFETIME_MS: Record<AuthTokenType, number> = {
  password_reset: 60 * 60 * 1000,
  email_verify: 24 * 60 * 60 * 1000,
}

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex')

// A new token for the user; earlier unused ones of the same type stop working.
export async function issueAuthToken(userId: string, type: AuthTokenType): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url')
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, type, usedAt: null } }),
    prisma.authToken.create({
      data: {
        userId,
        type,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + LIFETIME_MS[type]),
      },
    }),
  ])
  return token
}

// Use a token: returns whose it is, or null if it is unknown, expired or already
// used. Marking it used and checking it happen in one statement, so two
// requests with the same token can't both succeed.
export async function consumeAuthToken(token: string, type: AuthTokenType): Promise<string | null> {
  const tokenHash = hash(token)
  const now = new Date()
  const row = await prisma.authToken.findUnique({ where: { tokenHash } })
  if (!row || row.type !== type) return null
  const { count } = await prisma.authToken.updateMany({
    where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  })
  return count === 1 ? row.userId : null
}
