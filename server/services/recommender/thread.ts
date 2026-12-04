// Suggestions off the main thread (P6.4, the user's choice). rules-v2 takes
// ~0.6 s for a typical home and several seconds for a big open plan; worked
// out on the API's own thread, every other request would wait that long. So
// one long-lived worker thread (worker.ts) does it, one ask at a time, while
// the API keeps answering. The worker starts on the first ask; if it dies or
// an ask runs past the time limit, what it had is refused and the next ask
// starts a new one.
import path from 'path'
import { Worker } from 'worker_threads'
import { logger } from '../../config/logger'
import { ServiceUnavailableError } from '../../errors'
import type { ThreadAnswer } from './registry'
import type { RecommendInput, RoomSuggestions } from './types'

// Far above the slowest plan of the eval (~6 s).
export const THREAD_TIMEOUT_MS = 30_000

interface Pending {
  resolve: (rooms: RoomSuggestions[]) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

const busy = () =>
  new ServiceUnavailableError(
    'Furniture suggestions are not available right now. Please try again.',
    'SUGGESTIONS_UNAVAILABLE',
  )

// Refuse everything the worker had, and let the next ask start a new one.
function drop(w: Worker, why: string, err: unknown) {
  if (worker !== w) return
  worker = null
  logger.error({ err, asks: pending.size }, `Suggestions thread ${why}`)
  for (const p of pending.values()) {
    clearTimeout(p.timer)
    p.reject(busy())
  }
  pending.clear()
  void w.terminate()
}

function start(): Worker {
  // The thread runs the TypeScript sources as the server does (tsx).
  const w = new Worker(path.join(__dirname, 'worker.ts'), { execArgv: ['--import', 'tsx'] })
  // Never what keeps the process alive (shutdown, tests).
  w.unref()
  w.on('message', (msg: ThreadAnswer) => {
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    clearTimeout(p.timer)
    if ('rooms' in msg) p.resolve(msg.rooms)
    else p.reject(new Error(msg.error))
  })
  w.on('error', (err) => drop(w, 'failed', err))
  w.on('exit', (code) => drop(w, 'stopped', new Error(`exit code ${code}`)))
  return w
}

// The recommender `name`'s answer for `input`, worked out on the thread.
// Rejects with a 503 if the thread fails or takes longer than `timeoutMs`.
export function recommendOffThread(
  name: string,
  input: RecommendInput,
  timeoutMs = THREAD_TIMEOUT_MS,
): Promise<RoomSuggestions[]> {
  const w = (worker ??= start())
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => drop(w, 'timed out', new Error(`ask ${id}`)), timeoutMs)
    pending.set(id, { resolve, reject, timer })
    w.postMessage({ id, recommender: name, input })
  })
}
