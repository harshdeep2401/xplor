import * as Sentry from '@sentry/browser'
import { http, HttpResponse } from 'msw'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import apiClient from '../apiClient'
import { clearSession, setSession } from '../session'
import { API, server } from '../../test/server'
import {
  initErrorReporting,
  noteApiFailure,
  reportError,
  resetErrorReportingForTests,
} from './index'

// The real Sentry SDK with a fake transport: what would leave the browser is
// captured here instead of being sent.
interface SentEvent {
  user?: Record<string, unknown>
  tags: Record<string, string>
  extra?: Record<string, unknown>
  exception: { values: { value: string }[] }
  breadcrumbs?: { category?: string; message?: string; data?: Record<string, unknown> }[]
}
const sent: SentEvent[] = []
const transport = (options: Parameters<typeof Sentry.createTransport>[0]) =>
  Sentry.createTransport(options, async (request) => {
    const body =
      typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body)
    for (const line of body.split('\n')) {
      const item = JSON.parse(line) as Record<string, unknown>
      if ('exception' in item) sent.push(item as unknown as SentEvent)
    }
    return { statusCode: 200 }
  })

const DSN = 'https://public@o0.ingest.sentry.io/1'

beforeEach(() => {
  sent.length = 0
  resetErrorReportingForTests()
  clearSession()
})
afterAll(() => Sentry.close())

describe('error reporting', () => {
  test('off without a DSN: reporting and breadcrumbs are no-ops', async () => {
    expect(await initErrorReporting(undefined)).toBe(false)
    reportError(new Error('nobody hears this'))
    noteApiFailure({ method: 'get', url: '/x', status: 500 })
    await Sentry.flush(500)
    expect(sent).toHaveLength(0)
  })

  test('on: early errors are queued; failed API calls become breadcrumbs with their request id', async () => {
    setSession({ id: 'u1', name: 'Ada', email: 'ada@example.test' })
    const loading = initErrorReporting(DSN, { transport, defaultIntegrations: false })
    // Reported while the SDK is still loading: kept and sent once it is ready.
    reportError(new Error('early crash'))
    expect(await loading).toBe(true)

    server.use(
      http.get(`${API}/projects/p1`, () =>
        HttpResponse.json(
          { message: 'Something went wrong', code: 'INTERNAL_ERROR' },
          { status: 500, headers: { 'X-Request-Id': 'req-42' } },
        ),
      ),
    )
    await apiClient.get('/projects/p1?sig=secret').catch(() => {})
    reportError(new Error('Could not draw the plan of ada@example.test'), {
      tags: { area: 'render' },
      extra: { token: 'abc' },
    })
    await Sentry.flush(2000)

    expect(sent.map((e) => e.exception.values[0].value)).toEqual([
      'early crash',
      'Could not draw the plan of [email]',
    ])
    const [, crash] = sent
    // Who: an id only, never the name or email the browser knows.
    expect(crash.user).toEqual({ id: 'u1' })
    expect(crash.tags).toMatchObject({ service: 'xplor-web', area: 'render' })
    expect(crash.extra).toEqual({ token: '[redacted]' })
    expect(crash.breadcrumbs).toContainEqual(
      expect.objectContaining({
        category: 'api',
        message: 'GET /projects/p1 → 500',
        data: { request_id: 'req-42' },
      }),
    )
  })

  test('signed out: no user on the event', async () => {
    await initErrorReporting(DSN, { transport, defaultIntegrations: false })
    noteApiFailure({})
    reportError(new Error('boom'))
    await Sentry.flush(2000)
    expect(sent).toHaveLength(1)
    expect(sent[0].user).toBeUndefined()
    expect(sent[0].breadcrumbs).toContainEqual(
      expect.objectContaining({ category: 'api', message: 'GET (unknown url) → no response' }),
    )
  })
})
