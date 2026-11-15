import { describe, expect, test, vi } from 'vitest'
import type { JobSummary } from '../../types/api'
import { PollTimeoutError, pollJob } from './pollJob'

const job = (status: JobSummary['status'], progress = 0): JobSummary => ({
  id: 'j1',
  status,
  progress,
})
const noWait = () => Promise.resolve()

describe('pollJob', () => {
  test('asks right away, then until the job has finished, reporting each answer', async () => {
    const answers = [job('pending'), job('processing', 25), job('completed', 100)]
    const fetchJob = vi.fn(async () => answers.shift()!)
    const onUpdate = vi.fn()
    const sleep = vi.fn(noWait)

    const done = await pollJob(fetchJob, { onUpdate, sleep, intervalMs: 500 })

    expect(done.status).toBe('completed')
    expect(fetchJob).toHaveBeenCalledTimes(3)
    expect(onUpdate.mock.calls.map(([j]) => j.progress)).toEqual([0, 25, 100])
    expect(sleep).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(500)
  })

  test('a failed job is a finished job', async () => {
    const done = await pollJob(async () => job('failed'), { sleep: noWait })
    expect(done.status).toBe('failed')
  })

  test('skips a network blip but gives up after several in a row', async () => {
    const blip = new Error('network')
    const answers: Array<JobSummary | Error> = [blip, job('completed')]
    const recovered = await pollJob(
      async () => {
        const next = answers.shift()!
        if (next instanceof Error) throw next
        return next
      },
      { sleep: noWait },
    )
    expect(recovered.status).toBe('completed')

    const fetchJob = vi.fn(async () => {
      throw blip
    })
    await expect(pollJob(fetchJob, { sleep: noWait, maxConsecutiveErrors: 3 })).rejects.toBe(blip)
    expect(fetchJob).toHaveBeenCalledTimes(3)
  })

  test('gives up after the timeout', async () => {
    await expect(
      pollJob(async () => job('processing'), { sleep: noWait, intervalMs: 1000, timeoutMs: 3000 }),
    ).rejects.toBeInstanceOf(PollTimeoutError)
  })

  test('stops when aborted', async () => {
    const controller = new AbortController()
    const fetchJob = vi.fn(async () => job('processing'))
    const sleep = vi.fn(async () => controller.abort())
    await expect(pollJob(fetchJob, { sleep, signal: controller.signal })).rejects.toThrow()
    expect(fetchJob).toHaveBeenCalledTimes(1)
  })
})
