import type { FloorPlanUploadResponse, ImportResult } from '../../types/api'

// What the 2D editor shows after an import, from the finished detection job.
export function importResultFromJob(job: FloorPlanUploadResponse['job']): ImportResult {
  return job.status === 'completed'
    ? { status: 'completed', wallCount: job.metadata?.wallCount ?? 0 }
    : { status: 'failed', error: job.errorMessage || 'Detection failed' }
}
