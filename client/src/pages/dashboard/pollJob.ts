import type { JobSummary } from '../../types/api'

export class PollTimeoutError extends Error {
  constructor() {
    super('This is taking longer than expected.')
    this.name = 'PollTimeoutError'
  }
}

interface PollOptions {
  onUpdate?: (job: JobSummary) => void
  intervalMs?: number
  // Give up (the job itself keeps running on the server) after this long.
  timeoutMs?: number
  // Network blips are skipped; this many in a row end the wait.
  maxConsecutiveErrors?: number
  signal?: AbortSignal
  sleep?: (ms: number) => Promise<void>
}

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// Ask for the job until it has finished (completed or failed). The first ask is
// immediate. Returns the finished job; throws PollTimeoutError, the last network
// error, or an AbortError when `signal` is aborted.
export async function pollJob(
  fetchJob: () => Promise<JobSummary>,
  {
    onUpdate,
    intervalMs = 1000,
    timeoutMs = 3 * 60_000,
    maxConsecutiveErrors = 3,
    signal,
    sleep = sleepFor,
  }: PollOptions = {},
): Promise<JobSummary> {
  let waited = 0
  let errors = 0
  for (;;) {
    signal?.throwIfAborted()
    try {
      const job = await fetchJob()
      errors = 0
      onUpdate?.(job)
      if (job.status === 'completed' || job.status === 'failed') return job
    } catch (error) {
      errors += 1
      if (errors >= maxConsecutiveErrors) throw error
    }
    if (waited >= timeoutMs) throw new PollTimeoutError()
    await sleep(intervalMs)
    waited += intervalMs
  }
}
