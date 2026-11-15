import jwt from 'jsonwebtoken'
import { expect, test } from 'vitest'
import { signAppToken, verifyAppToken } from './tokens'

const secret = process.env.JWT_SECRET!
const user = { id: 'u1', email: 'ada@example.test', tokenVersion: 3 }
const claims = { id: 'u1', email: 'ada@example.test', tv: 3, jti: 'x' }

test('a signed token verifies, carries its version and id, and expires in 7 days', () => {
  const token = signAppToken(user)
  expect(verifyAppToken(token)).toMatchObject({ id: 'u1', email: user.email, tv: 3 })
  const { exp, iat, jti } = jwt.decode(token) as { exp: number; iat: number; jti: string }
  expect(exp - iat).toBe(7 * 24 * 3600)
  expect(jti).toMatch(/^[0-9a-f-]{36}$/)
  expect(JSON.parse(atob(token.split('.')[0]))).toMatchObject({ alg: 'HS256' })
  // Every token has its own id (what signing out revokes).
  expect(jwt.decode(signAppToken(user))).not.toMatchObject({ jti })
})

test('forged, expired, other-algorithm and malformed tokens are refused', () => {
  expect(verifyAppToken(jwt.sign(claims, 'another-secret'))).toBeNull()
  expect(verifyAppToken(jwt.sign(claims, secret, { expiresIn: -1 }))).toBeNull()
  // Same secret, different algorithm: only HS256 is accepted.
  expect(verifyAppToken(jwt.sign(claims, secret, { algorithm: 'HS512' }))).toBeNull()
  // An unsigned token ("alg": "none").
  const none = `${btoa('{"alg":"none","typ":"JWT"}')}.${btoa(JSON.stringify(claims))}.`
  expect(verifyAppToken(none)).toBeNull()
  expect(verifyAppToken('not-a-token')).toBeNull()
  // Valid signature but missing user id, version or token id.
  expect(verifyAppToken(jwt.sign({ email: 'x', tv: 0, jti: 'x' }, secret))).toBeNull()
  expect(verifyAppToken(jwt.sign({ id: 'u1', jti: 'x' }, secret))).toBeNull()
  expect(verifyAppToken(jwt.sign({ id: 'u1', tv: 0 }, secret))).toBeNull()
})
