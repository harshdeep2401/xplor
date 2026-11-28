import { EventEmitter } from 'events'
import { afterEach, describe, expect, test, vi } from 'vitest'

// The Redis connection's life cycle (ready, close) with a fake client, so it
// is covered without a Redis server; rateLimitStore.test.ts runs the store
// against a real one when TEST_REDIS_URL is set.
class FakeClient extends EventEmitter {
  isOpen = false
  isReady = false
  close = vi.fn(async () => {
    this.isOpen = this.isReady = false
  })
  destroy = vi.fn(() => {
    this.isOpen = this.isReady = false
  })
  sendCommand = vi.fn(async () => 'OK')
  connect = vi.fn(async () => {
    this.isOpen = true
  })
  becomeReady() {
    this.isReady = true
    this.emit('ready')
  }
}

const clients = vi.hoisted(() => [] as unknown[])
vi.mock('redis', () => ({
  createClient: () => {
    const client = new FakeClient()
    clients.push(client)
    return client
  },
}))

const { closeRateLimitStore, limiterStore, rateLimitStoreReady } = await import('./rateLimitStore')
const config = (url: string) => ({ RATE_LIMIT_STORE: 'redis' as const, REDIS_URL: url })
const last = () => clients[clients.length - 1] as FakeClient

afterEach(closeRateLimitStore)

describe('the shared Redis connection', () => {
  test('one connection per Redis URL, shared by every limiter', () => {
    limiterStore('a', config('redis://one:6379'))
    limiterStore('b', config('redis://one:6379'))
    const before = clients.length
    limiterStore('c', config('redis://two:6379'))
    expect(clients.length).toBe(before + 1)
  })

  test('ready: waits for the connection, then resolves at once', async () => {
    limiterStore('a', config('redis://ready:6379'))
    const client = last()
    const waiting = rateLimitStoreReady('redis://ready:6379')
    client.becomeReady()
    await expect(waiting).resolves.toBeUndefined()
    await expect(rateLimitStoreReady('redis://ready:6379')).resolves.toBeUndefined()
    // A URL nobody uses has nothing to wait for.
    await expect(rateLimitStoreReady('redis://unused:6379')).resolves.toBeUndefined()
  })

  test('ready gives up after its timeout', async () => {
    limiterStore('a', config('redis://slow:6379'))
    await expect(rateLimitStoreReady('redis://slow:6379', 20)).rejects.toThrow(/did not answer/)
  })

  test('closing: a ready connection quits politely, a connecting one is dropped', async () => {
    limiterStore('a', config('redis://ok:6379'))
    const ready = last()
    ready.becomeReady()
    limiterStore('a', config('redis://connecting:6379'))
    const connecting = last()
    await closeRateLimitStore()
    expect(ready.close).toHaveBeenCalled()
    expect(connecting.destroy).toHaveBeenCalled()
  })

  test('connection errors are logged, not thrown', () => {
    limiterStore('a', config('redis://flaky:6379'))
    expect(() => last().emit('error', new Error('ECONNRESET'))).not.toThrow()
    expect(() => last().emit('error', new Error('again, within a minute'))).not.toThrow()
  })
})
