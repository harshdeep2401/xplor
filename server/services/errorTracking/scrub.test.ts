import { describe, expect, test } from 'vitest'
import { REDACTED, scrubEvent, scrubText, scrubValue, withoutQuery } from './scrub'

describe('scrubText', () => {
  test('masks email addresses and link secrets, keeps the rest', () => {
    expect(scrubText('No account for ada.l+x@example.co.uk here')).toBe(
      'No account for [email] here',
    )
    expect(scrubText('GET /uploads/a.png?exp=1&sig=abc123 failed')).toBe(
      `GET /uploads/a.png?exp=1&sig=${REDACTED} failed`,
    )
    expect(scrubText('/reset-password?token=s3cr3t#x')).toBe(`/reset-password?token=${REDACTED}#x`)
    expect(scrubText('Cannot read properties of undefined')).toBe(
      'Cannot read properties of undefined',
    )
  })
})

describe('withoutQuery', () => {
  test('drops the query and fragment', () => {
    expect(withoutQuery('https://api.x/api/p?a=1#b')).toBe('https://api.x/api/p')
    expect(withoutQuery('/api/p#b')).toBe('/api/p')
    expect(withoutQuery('/api/p')).toBe('/api/p')
  })
})

describe('scrubValue', () => {
  test('redacts secret-named keys at any depth, masks text, keeps other values', () => {
    expect(
      scrubValue({
        password: 'hunter2',
        nested: { apiKey: 'k', Authorization: 'Bearer x', list: ['me@x.test', 3, null] },
        sig: 'abc',
        count: 2,
      }),
    ).toEqual({
      password: REDACTED,
      nested: { apiKey: REDACTED, Authorization: REDACTED, list: ['[email]', 3, null] },
      sig: REDACTED,
      count: 2,
    })
  })

  test('stops at a fixed depth', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }
    expect(JSON.stringify(scrubValue(deep))).toContain('[too deep]')
  })
})

describe('scrubEvent', () => {
  test('keeps only the user id, drops cookies, bodies, queries and most headers', () => {
    const event = scrubEvent({
      message: 'Failed for ada@example.test',
      user: { id: 'u1', email: 'ada@example.test', ip_address: '1.2.3.4' },
      request: {
        url: 'https://api.x/api/auth/reset-password?token=t',
        method: 'POST',
        cookies: { xplor_session: 'jwt' },
        data: { password: 'p' },
        query_string: 'token=t',
        headers: { Cookie: 'xplor_session=jwt', 'User-Agent': 'UA', 'X-Request-Id': 'r1' },
      },
      exception: { values: [{ type: 'Error', value: 'mail to bob@example.test failed' }] },
      breadcrumbs: [
        { message: 'to ada@example.test', data: { url: '/uploads/f?sig=s', token: 'x' } },
        { category: 'navigation' },
      ],
      extra: { body: { password: 'p' } },
      contexts: { job: { email: 'x@y.test' } },
      tags: { request_id: 'r1' },
    })
    expect(event.user).toEqual({ id: 'u1' })
    expect(event.request).toEqual({
      url: 'https://api.x/api/auth/reset-password',
      method: 'POST',
      headers: { 'User-Agent': 'UA', 'X-Request-Id': 'r1' },
    })
    expect(event.message).toBe('Failed for [email]')
    expect(event.exception?.values?.[0].value).toBe('mail to [email] failed')
    expect(event.breadcrumbs?.[0]).toEqual({
      message: 'to [email]',
      data: { url: '/uploads/f', token: REDACTED },
    })
    expect(event.extra).toEqual({ body: { password: REDACTED } })
    expect(event.contexts).toEqual({ job: { email: '[email]' } })
    expect(event.tags).toEqual({ request_id: 'r1' })
  })

  test('an anonymous user is dropped; an empty event passes through', () => {
    expect(scrubEvent({ user: { ip_address: '1.2.3.4' } }).user).toBeUndefined()
    expect(scrubEvent({ user: { id: 7 } }).user).toEqual({ id: '7' })
    expect(scrubEvent({})).toEqual({})
  })
})
