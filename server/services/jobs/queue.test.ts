import { describe, expect, test } from 'vitest'
import { PermanentJobError, backoffMs, decideFailure } from './queue'

describe('backoffMs', () => {
  test('doubles from 5 s and stops at a minute', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(backoffMs)).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000,
    ])
  })

  test('treats nonsense attempts as the first', () => {
    expect(backoffMs(0)).toBe(5_000)
    expect(backoffMs(-3)).toBe(5_000)
  })
})

describe('decideFailure', () => {
  test('transient errors are retried after the backoff while attempts remain', () => {
    expect(decideFailure(new Error('timeout'), 1, 3)).toEqual({ action: 'retry', delayMs: 5_000 })
    expect(decideFailure(new Error('timeout'), 2, 3)).toEqual({ action: 'retry', delayMs: 10_000 })
  })

  test('the last attempt fails the job', () => {
    expect(decideFailure(new Error('timeout'), 3, 3)).toEqual({
      action: 'fail',
      code: 'RETRIES_EXHAUSTED',
    })
  })

  test('permanent errors are never retried, with their own code', () => {
    const error = new PermanentJobError('DETECTION_FAILED', 'No walls')
    expect(decideFailure(error, 1, 3)).toEqual({ action: 'fail', code: 'DETECTION_FAILED' })
  })

  test('anything thrown that is not an Error still counts as transient', () => {
    expect(decideFailure('boom', 1, 3).action).toBe('retry')
  })
})
