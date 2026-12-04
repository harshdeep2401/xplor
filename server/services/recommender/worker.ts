// The suggestions thread's entry (thread.ts starts it): answers each ask in
// turn. Kept to the wiring; the work is registry.ts `answer`.
import { parentPort } from 'worker_threads'
import { answer, type ThreadAsk } from './registry'

parentPort?.on('message', (ask: ThreadAsk) => parentPort?.postMessage(answer(ask)))
