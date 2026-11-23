// Error tracking (Sentry): errors nobody expected (a 500, a crash, a job that
// failed for a reason other than a bad image) are sent to Sentry, so they are
// noticed without reading the logs. Off unless SENTRY_DSN is set; then
// reportError is a no-op and nothing leaves the machine.
//
//   reportError(err, { requestId: req.id, userId: req.user?.id })
//
// Every event goes through scrubEvent (./scrub.ts) first: a user id, never an
// email; no cookies, bodies or query strings. Events carry the request id as
// the `request_id` tag: the X-Request-Id a user quotes finds the event.
//
// initErrorTracking runs first thing in server.ts (before Express is loaded),
// so Sentry also catches crashes that escape every handler. Errors only: no
// performance tracing.
import * as Sentry from '@sentry/node'
import { env } from '../../config/env'
import { scrubEvent } from './scrub'

let enabled = false

export interface ErrorContext {
  requestId?: string
  userId?: string
  // Short searchable facts: { area: 'jobs', jobType: '...' }.
  tags?: Record<string, string>
  // Anything else useful; scrubbed like the rest of the event.
  extra?: Record<string, unknown>
}

// Start reporting if a DSN is configured. `overrides` are for tests (a fake
// transport). True when reporting is on.
export function initErrorTracking(overrides: Partial<Sentry.NodeOptions> = {}): boolean {
  const dsn = overrides.dsn ?? env.SENTRY_DSN
  if (!dsn) return false
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT,
    release: env.SENTRY_RELEASE,
    // Never attach IP addresses, cookies or request bodies.
    sendDefaultPii: false,
    beforeSend: (event) => scrubEvent(event),
    initialScope: { tags: { service: 'xplor-api' } },
    ...overrides,
  })
  enabled = true
  return true
}

export function isErrorTrackingOn(): boolean {
  return enabled
}

export function reportError(error: unknown, context: ErrorContext = {}): void {
  if (!enabled) return
  Sentry.withScope((scope) => {
    if (context.requestId) scope.setTag('request_id', context.requestId)
    if (context.userId) scope.setUser({ id: context.userId })
    for (const [name, value] of Object.entries(context.tags ?? {})) scope.setTag(name, value)
    if (context.extra) scope.setExtras(context.extra)
    Sentry.captureException(error)
  })
}

// Wait (briefly) for queued events to be sent: before the process exits.
export async function flushErrorTracking(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs)
}
