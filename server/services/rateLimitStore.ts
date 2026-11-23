// Where the rate limiters (middleware/security.ts) keep their counts.
//
//   RATE_LIMIT_STORE=memory  each server process counts on its own (default;
//                            development, tests, a single server)
//   RATE_LIMIT_STORE=redis   every process shares one count in Redis (REDIS_URL),
//                            so running two servers doesn't double the limits
//
// Redis being down must not take the API down with it, nor switch the limits
// off: while it is unreachable (or slow), each process counts in memory, then
// goes back to Redis once it answers. Commands never queue up waiting for a
// connection, so a request never hangs on Redis.
import { createClient } from 'redis'
import { RedisStore, type RedisReply } from 'rate-limit-redis'
import {
  MemoryStore,
  type ClientRateLimitInfo,
  type IncrementResponse,
  type Options,
  type Store,
} from 'express-rate-limit'
import { env } from '../config/env'
import { logger } from '../config/logger'
import { reportError } from './errorTracking'

// A Redis answer slower than this counts as Redis being unavailable.
export const REDIS_TIMEOUT_MS = 500
// Problems are logged (and reported) at most this often per limiter.
const COMPLAIN_EVERY_MS = 60_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Redis did not answer within ${ms} ms`)), ms)
    timer.unref()
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Tries the shared store first; counts in memory whenever it fails.
export class FallbackStore implements Store {
  // Counts are shared between processes (express-rate-limit checks this).
  localKeys = false
  private readonly memory = new MemoryStore()
  private lastComplaint = 0

  constructor(
    private readonly shared: Store,
    readonly name: string,
    private readonly timeoutMs = REDIS_TIMEOUT_MS,
  ) {}

  private complain(error: unknown) {
    const now = Date.now()
    if (now - this.lastComplaint < COMPLAIN_EVERY_MS) return
    this.lastComplaint = now
    logger.warn(
      { err: error, limiter: this.name },
      'Rate-limit store unavailable; counting in memory for now',
    )
    reportError(error, { tags: { area: 'rate-limit', limiter: this.name } })
  }

  private async attempt<T>(shared: () => Promise<T>, local: () => Promise<T> | T): Promise<T> {
    try {
      return await withTimeout(shared(), this.timeoutMs)
    } catch (error) {
      this.complain(error)
      return local()
    }
  }

  init(options: Options): void {
    this.memory.init(options)
    // Loads Redis's scripts; if Redis is down they are loaded on first use.
    void (async () => this.shared.init?.(options))().catch((error: unknown) => this.complain(error))
  }

  get(key: string): Promise<ClientRateLimitInfo | undefined> {
    return this.attempt(
      async () => this.shared.get?.(key),
      () => this.memory.get(key),
    )
  }

  increment(key: string): Promise<IncrementResponse> {
    return this.attempt(
      async () => this.shared.increment(key),
      () => this.memory.increment(key),
    )
  }

  decrement(key: string): Promise<void> {
    return this.attempt(
      async () => this.shared.decrement(key),
      () => this.memory.decrement(key),
    )
  }

  resetKey(key: string): Promise<void> {
    return this.attempt(
      async () => this.shared.resetKey(key),
      () => this.memory.resetKey(key),
    )
  }
}

type Client = ReturnType<typeof createClient>
const clients = new Map<string, Client>()

// One connection per Redis for all the limiters, opened on first use.
function redisClient(url: string): Client {
  const existing = clients.get(url)
  if (existing) return existing
  let lastComplaint = 0
  const created: Client = createClient({
    url,
    // Fail fast while disconnected instead of queueing commands.
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => Math.min(250 * 2 ** retries, 10_000),
    },
  })
  created.on('error', (err: unknown) => {
    const now = Date.now()
    if (now - lastComplaint < COMPLAIN_EVERY_MS) return
    lastComplaint = now
    logger.warn({ err }, 'Redis connection problem (rate limits); retrying')
  })
  created.on('ready', () => logger.info('Rate limits are counted in Redis'))
  // Keeps retrying in the background (reconnectStrategy); errors land above.
  created.connect().catch(() => {})
  clients.set(url, created)
  return created
}

// A store for one limiter (`name` keeps its keys apart), or undefined to use
// express-rate-limit's own memory store.
export function limiterStore(
  name: string,
  config: Pick<typeof env, 'RATE_LIMIT_STORE' | 'REDIS_URL'> = env,
): Store | undefined {
  if (config.RATE_LIMIT_STORE !== 'redis' || !config.REDIS_URL) return undefined
  const redis = redisClient(config.REDIS_URL)
  const shared = new RedisStore({
    prefix: `xplor:rl:${name}:`,
    sendCommand: (...args: string[]) => redis.sendCommand<RedisReply>(args),
  })
  return new FallbackStore(shared, name)
}

// Resolves once the connection to `url` is ready (tests; at start-up the first
// requests simply count in memory until it is).
export async function rateLimitStoreReady(url: string, timeoutMs = 5000): Promise<void> {
  const c = clients.get(url)
  if (!c || c.isReady) return
  await withTimeout(new Promise<void>((resolve) => c.once('ready', () => resolve())), timeoutMs)
}

// Close the shared connections (shutdown, tests).
export async function closeRateLimitStore(): Promise<void> {
  const open = [...clients.values()]
  clients.clear()
  await Promise.all(
    open.map(async (c) => {
      if (c.isReady) await c.close().catch(() => c.destroy())
      else if (c.isOpen) c.destroy()
    }),
  )
}
