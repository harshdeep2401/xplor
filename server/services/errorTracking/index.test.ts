import * as Sentry from '@sentry/node'
import { afterAll, describe, expect, test } from 'vitest'
import { flushErrorTracking, initErrorTracking, isErrorTrackingOn, reportError } from './index'

// The real Sentry SDK with a fake transport: what would leave the server is
// captured here instead of being sent.
const sent: Record<string, unknown>[] = []
const transport = (options: Parameters<typeof Sentry.createTransport>[0]) =>
  Sentry.createTransport(options, async (request) => {
    const body =
      typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body)
    for (const line of body.split('\n')) {
      const item = JSON.parse(line) as Record<string, unknown>
      if ('exception' in item) sent.push(item)
    }
    return { statusCode: 200 }
  })

afterAll(() => Sentry.close())

describe('error tracking', () => {
  test('off without a DSN: reporting is a no-op', async () => {
    expect(initErrorTracking()).toBe(false)
    expect(isErrorTrackingOn()).toBe(false)
    reportError(new Error('nobody hears this'))
    await flushErrorTracking()
    expect(sent).toHaveLength(0)
  })

  test('on: events carry the request id and a user id, and nothing personal', async () => {
    expect(
      initErrorTracking({
        dsn: 'https://public@o0.ingest.sentry.io/1',
        transport,
        // Not needed to capture errors; keeps the test free of global hooks.
        skipOpenTelemetrySetup: true,
        defaultIntegrations: false,
      }),
    ).toBe(true)
    expect(isErrorTrackingOn()).toBe(true)

    reportError(new Error('Could not email ada@example.test'), {
      requestId: 'req-123',
      userId: 'user-1',
      tags: { area: 'mail' },
      extra: { password: 'hunter2', link: '/uploads/a.png?exp=1&sig=abc' },
    })
    await flushErrorTracking()

    expect(sent).toHaveLength(1)
    const event = sent[0] as {
      tags: Record<string, string>
      user: Record<string, unknown>
      extra: Record<string, unknown>
      exception: { values: { value: string }[] }
      environment: string
    }
    expect(event.tags).toMatchObject({ request_id: 'req-123', area: 'mail', service: 'xplor-api' })
    expect(event.user).toEqual({ id: 'user-1' })
    expect(event.exception.values[0].value).toBe('Could not email [email]')
    expect(event.extra).toEqual({
      password: '[redacted]',
      link: '/uploads/a.png?exp=1&sig=[redacted]',
    })
    expect(event.environment).toBe('test')
  })
})
