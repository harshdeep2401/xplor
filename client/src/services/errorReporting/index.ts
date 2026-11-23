// Error reporting for the browser (Sentry). Crashes nobody expected (a render
// error the ErrorBoundary caught, an uncaught exception, a rejected promise)
// are sent to Sentry. Off unless VITE_SENTRY_DSN is set: then everything here
// is a no-op and nothing leaves the browser.
//
// The Sentry SDK is loaded on demand, after the page starts, so it never
// weighs on the first load; errors reported before it arrives are queued.
// Every event goes through scrubEvent (./scrub.ts): the user is an id, never
// an email; no cookies, bodies or query strings. Failed API calls become
// breadcrumbs carrying the server's X-Request-Id, which finds the matching
// server log line and server-side event.
import type { BrowserOptions } from '@sentry/browser'
import type * as SentrySdk from './sdk'
import { getUser } from '../session'
import { scrubEvent, withoutQuery } from './scrub'

type Sentry = typeof SentrySdk

export interface ReportContext {
  tags?: Record<string, string>
  extra?: Record<string, unknown>
}

const MAX_QUEUED = 20
let sentry: Sentry | null = null
let wanted = false
const queued: [unknown, ReportContext][] = []

function capture(s: Sentry, error: unknown, context: ReportContext) {
  s.withScope((scope) => {
    for (const [name, value] of Object.entries(context.tags ?? {})) scope.setTag(name, value)
    if (context.extra) scope.setExtras(context.extra)
    s.captureException(error)
  })
}

// Start reporting when a DSN is configured; true when it is on. `overrides`
// are for tests (a fake transport).
export async function initErrorReporting(
  dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN,
  overrides: Partial<BrowserOptions> = {},
): Promise<boolean> {
  if (!dsn) return false
  wanted = true
  const s = await import('./sdk')
  s.init({
    dsn,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
    // Never attach IP addresses or cookies.
    sendDefaultPii: false,
    // Console messages can hold anything: not kept as breadcrumbs.
    integrations: (defaults) =>
      defaults
        .filter((i) => i.name !== 'Breadcrumbs')
        .concat(s.breadcrumbsIntegration({ console: false })),
    beforeSend(event) {
      const id = getUser()?.id
      event.user = id ? { id } : undefined
      return scrubEvent(event)
    },
    initialScope: { tags: { service: 'xplor-web' } },
    ...overrides,
  })
  sentry = s
  for (const [error, context] of queued.splice(0)) capture(s, error, context)
  return true
}

export function reportError(error: unknown, context: ReportContext = {}): void {
  if (sentry) capture(sentry, error, context)
  else if (wanted && queued.length < MAX_QUEUED) queued.push([error, context])
}

// A failed API call (apiClient): kept as a breadcrumb, so a crash that follows
// shows which request failed and its request id.
export function noteApiFailure(failure: {
  method?: string
  url?: string
  status?: number
  requestId?: string
}): void {
  sentry?.addBreadcrumb({
    category: 'api',
    level: 'error',
    message: [
      (failure.method ?? 'get').toUpperCase(),
      failure.url ? withoutQuery(failure.url) : '(unknown url)',
      '→',
      failure.status ?? 'no response',
    ].join(' '),
    data: failure.requestId ? { request_id: failure.requestId } : undefined,
  })
}

// Tests only: forget the loaded SDK.
export function resetErrorReportingForTests(): void {
  sentry = null
  wanted = false
  queued.length = 0
}
