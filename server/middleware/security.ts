import type { Request, RequestHandler } from 'express'
import helmet from 'helmet'
import { ipKeyGenerator, rateLimit, type Options, type Store } from 'express-rate-limit'
import { env } from '../config/env'
import { ForbiddenError, TooManyRequestsError } from '../errors'
import { limiterStore } from '../services/rateLimitStore'
import { cspDirectives } from '../services/webApp'

// Security headers (helmet): no MIME sniffing, no framing, no X-Powered-By,
// HSTS, and a CSP that allows only what the app loads (services/webApp.ts; it
// matters for the pages this server serves with CLIENT_DIR). Furniture models,
// thumbnails and uploads may be loaded from another origin (localhost:5173 →
// :5001 in development), so resources may be read cross-origin; the CORS
// allow-list still decides which sites may call the API. The opener policy
// lets the Google sign-in popup report back to the page that opened it.
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: cspDirectives({
      catalogUrl: env.CATALOG_PUBLIC_URL,
      storageUrl: env.STORAGE_DRIVER === 'r2' ? env.R2_ENDPOINT_URL : undefined,
      firebaseProjectId: env.FIREBASE_PROJECT_ID,
      production: env.NODE_ENV === 'production',
    }),
  },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
})

// CSRF protection for the cookie session. A page on another site can make the
// browser send our cookie, but the browser also tells us where the request came
// from (Origin, or Referer on old browsers). Anything that changes data must
// come from an origin in CORS_ORIGINS. Requests with neither header are not
// browser form/fetch requests (scripts, curl, tests) and carry no ambient
// cookie, so they pass. The SameSite cookie attribute is the second layer.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function originOf(value: string | undefined): string | null | undefined {
  if (!value) return undefined
  try {
    return new URL(value).origin
  } catch {
    return null // present but unparseable, including the literal "null" origin
  }
}

export const originCheck: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next()
  const origin = originOf(req.get('origin'))
  const from = origin !== undefined ? origin : originOf(req.get('referer'))
  if (from !== undefined && (from === null || !env.CORS_ORIGINS.includes(from))) {
    throw new ForbiddenError(
      'This request came from a site that is not allowed to use XPLOR.',
      'CROSS_SITE_REQUEST',
    )
  }
  next()
}

// Requests are counted per signed-in user when known, else per IP address
// (behind a proxy, set TRUST_PROXY so the IP is the user's, not the proxy's).
function clientKey(req: Request): string {
  return req.user ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`
}

export interface LimitOptions {
  // Names the limiter's keys in a shared store (services/rateLimitStore.ts).
  name: string
  // What is being limited, in the message: "sign-in attempts".
  what: string
  limit: number
  windowMs: number
  // Count only failed requests (status >= 400): e.g. wrong passwords.
  failuresOnly?: boolean
  // Count only answered requests (status < 400): e.g. a quota on work done.
  successesOnly?: boolean
  // Where the counts live. Default: RATE_LIMIT_STORE (memory or Redis).
  store?: Store
}

// A limiter that answers with the usual error shape: 429 RATE_LIMITED plus a
// Retry-After header. Standard RateLimit headers tell clients where they stand.
export function createLimiter({
  name,
  what,
  limit,
  windowMs,
  failuresOnly = false,
  successesOnly = false,
  store = limiterStore(name),
}: LimitOptions) {
  const minutes = Math.ceil(windowMs / 60_000)
  const options: Partial<Options> = {
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: clientKey,
    skipSuccessfulRequests: failuresOnly,
    skipFailedRequests: successesOnly,
    ...(store ? { store } : {}),
    skip: () => env.RATE_LIMIT === 'off',
    handler: (_req, res, next) => {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)))
      next(
        new TooManyRequestsError(
          `Too many ${what}. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`,
        ),
      )
    },
  }
  return rateLimit(options)
}

const MINUTE = 60_000

// Everything under /api: generous, it only stops runaway clients and scripts.
export const apiLimiter: RequestHandler = createLimiter({
  name: 'api',
  what: 'requests',
  limit: 600,
  windowMs: 5 * MINUTE,
})

// Sign-in and sign-up: only failures count, so password guessing is slow while
// people who type their password right are never blocked.
export const authLimiter: RequestHandler = createLimiter({
  name: 'auth',
  what: 'failed sign-in attempts',
  limit: 10,
  windowMs: 15 * MINUTE,
  failuresOnly: true,
})

// Endpoints that send an email (password reset, verification): every request
// counts, so nobody can use them to flood an inbox.
export const emailLimiter: RequestHandler = createLimiter({
  name: 'email',
  what: 'email requests',
  limit: 5,
  windowMs: 60 * MINUTE,
})

// Floor-plan detection runs on the GPU machine: the most expensive request.
export const detectionLimiter: RequestHandler = createLimiter({
  name: 'detection',
  what: 'floor-plan uploads',
  limit: 20,
  windowMs: 60 * MINUTE,
})

// The AI editor (P8.2): each request is one or two model calls. Only answered
// requests count: when the model is down (503) or the body is wrong, nothing
// was spent. The number is config (ASSISTANT_LIMIT_PER_HOUR) until P7 sets quotas.
export const assistantLimiter: RequestHandler = createLimiter({
  name: 'assistant',
  what: 'assistant requests',
  limit: env.ASSISTANT_LIMIT_PER_HOUR,
  windowMs: 60 * MINUTE,
  successesOnly: true,
})

// Other uploads (models, textures, GLB exports on save).
export const uploadLimiter: RequestHandler = createLimiter({
  name: 'upload',
  what: 'uploads',
  limit: 120,
  windowMs: 15 * MINUTE,
})
