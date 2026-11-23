// What leaves this server in an error report (services/errorTracking): enough
// to find the bug, nothing that identifies a person or opens a door.
//   - the user is an id, never an email, name or IP address
//   - no cookies, request bodies, query strings or headers (but a few harmless ones)
//   - keys that name a secret (password, token, cookie, signature...) are redacted
//   - email addresses and link secrets (?sig=, ?token=) inside any text are masked
// Kept in step with the client's copy (client/src/services/errorReporting/scrub.ts).

// A Sentry event, loosely: only the parts this file touches are typed.
export interface ScrubbableEvent {
  message?: string
  user?: { id?: string | number; [key: string]: unknown }
  request?: {
    url?: string
    headers?: Record<string, string>
    cookies?: unknown
    data?: unknown
    query_string?: unknown
    [key: string]: unknown
  }
  exception?: { values?: { value?: string; [key: string]: unknown }[] }
  breadcrumbs?: { message?: string; data?: Record<string, unknown>; [key: string]: unknown }[]
  extra?: Record<string, unknown>
  contexts?: Record<string, unknown>
  tags?: Record<string, unknown>
  [key: string]: unknown
}

const SECRET_KEY = /pass(word)?|token|secret|authori[sz]ation|cookie|private.?key|api.?key|^sig$/i
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi
const LINK_SECRET = /([?&](?:sig|token|code)=)[^&\s#"']*/gi
const KEEP_HEADERS = new Set(['user-agent', 'content-type', 'x-request-id'])
const MAX_DEPTH = 6

export const REDACTED = '[redacted]'

export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]').replace(LINK_SECRET, `$1${REDACTED}`)
}

export function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/)
  return cut === -1 ? url : url.slice(0, cut)
}

// Any JSON-like value: secret-named keys redacted, text masked.
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value)
  if (value === null || typeof value !== 'object') return value
  if (depth >= MAX_DEPTH) return '[too deep]'
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1))
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      SECRET_KEY.test(key) ? REDACTED : scrubValue(v, depth + 1),
    ]),
  )
}

// Works on any SDK's event type; edits it in place and returns it.
export function scrubEvent<E extends object>(input: E): E {
  const event = input as ScrubbableEvent
  const id = event.user?.id
  if (event.user) event.user = id === undefined ? undefined : { id: String(id) }

  const request = event.request
  if (request) {
    delete request.cookies
    delete request.data
    delete request.query_string
    if (request.url) request.url = withoutQuery(request.url)
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(([name]) => KEEP_HEADERS.has(name.toLowerCase())),
      )
    }
  }

  if (event.message) event.message = scrubText(event.message)
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value)
  }
  for (const crumb of event.breadcrumbs ?? []) {
    if (crumb.message) crumb.message = scrubText(crumb.message)
    if (crumb.data) {
      const data = scrubValue(crumb.data) as Record<string, unknown>
      if (typeof data.url === 'string') data.url = withoutQuery(data.url)
      crumb.data = data
    }
  }
  if (event.extra) event.extra = scrubValue(event.extra) as Record<string, unknown>
  if (event.contexts) event.contexts = scrubValue(event.contexts) as Record<string, unknown>
  if (event.tags) event.tags = scrubValue(event.tags) as Record<string, unknown>
  return input
}
