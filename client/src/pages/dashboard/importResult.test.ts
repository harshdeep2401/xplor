import { describe, expect, test } from 'vitest'
import type { FloorPlanUploadResponse } from '../../types/api'
import { importResultFromJob } from './importResult'

type Job = FloorPlanUploadResponse['job']
const job = (patch: Partial<Job>) => ({ id: 'j1', status: 'completed', ...patch }) as Job

describe('importResultFromJob', () => {
  test('a completed job reports its wall count', () => {
    expect(importResultFromJob(job({ metadata: { wallCount: 12 } as Job['metadata'] }))).toEqual({
      status: 'completed',
      wallCount: 12,
    })
  })

  test('a completed job without metadata counts zero walls', () => {
    expect(importResultFromJob(job({ metadata: undefined }))).toEqual({
      status: 'completed',
      wallCount: 0,
    })
  })

  test('a failed job carries its error message', () => {
    expect(importResultFromJob(job({ status: 'failed', errorMessage: 'Blurry' }))).toEqual({
      status: 'failed',
      error: 'Blurry',
    })
  })

  test('a failed job without a message gets a default one', () => {
    expect(importResultFromJob(job({ status: 'failed', errorMessage: undefined }))).toEqual({
      status: 'failed',
      error: 'Detection failed',
    })
  })
})
