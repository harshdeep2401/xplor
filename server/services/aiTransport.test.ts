import http from 'node:http'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, test, vi } from 'vitest'
import type * as EnvModule from '../config/env'

// A real round trip: Node's fetch → an HTTP CONNECT proxy (as tailscaled's) →
// a stand-in AI service. Proves the proxy is used, with a multipart body.
const servers: net.Server[] = []
const listen = async (server: net.Server) => {
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return (server.address() as AddressInfo).port
}

afterEach(async () => {
  vi.resetModules()
  vi.doUnmock('../config/env')
  await Promise.all(
    servers.splice(0).map((s) => new Promise((resolve) => s.close(() => resolve(null)))),
  )
})

const withProxy = (url: string | undefined) =>
  vi.doMock('../config/env', async (importOriginal) => {
    const real = await importOriginal<typeof EnvModule>()
    return { env: { ...real.env, AI_SERVICE_PROXY_URL: url } }
  })

const aiStandIn = () =>
  http.createServer((req, res) => {
    let size = 0
    req.on('data', (chunk: Buffer) => (size += chunk.length))
    req.on('end', () => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ path: req.url, auth: req.headers.authorization, size }))
    })
  })

test('with AI_SERVICE_PROXY_URL, AI calls go through the proxy (CONNECT)', async () => {
  const aiPort = await listen(aiStandIn())
  const tunnels: string[] = []
  const proxy = http.createServer((_req, res) => res.writeHead(405).end())
  proxy.on('connect', (req, client: net.Socket, head: Buffer) => {
    tunnels.push(req.url ?? '')
    const [host, port] = (req.url ?? '').split(':')
    const upstream = net.connect(Number(port), host, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      upstream.write(head)
      upstream.pipe(client)
      client.pipe(upstream)
    })
    upstream.on('error', () => client.destroy())
  })
  const proxyPort = await listen(proxy)
  withProxy(`http://127.0.0.1:${proxyPort}`)
  const { aiFetch } = await import('./aiTransport')

  const form = new FormData()
  form.append('image', new Blob([new Uint8Array(1000)]), 'plan.png')
  const res = await aiFetch(`http://127.0.0.1:${aiPort}/process-floor-plan`, {
    method: 'POST',
    headers: { Authorization: 'Bearer s' },
    body: form,
  })

  expect(await res.json()).toMatchObject({ path: '/process-floor-plan', auth: 'Bearer s' })
  expect(tunnels).toEqual([`127.0.0.1:${aiPort}`])
})

test('without it, AI calls go out directly', async () => {
  const aiPort = await listen(aiStandIn())
  withProxy(undefined)
  const { aiFetch } = await import('./aiTransport')
  const res = await aiFetch(`http://127.0.0.1:${aiPort}/health`)
  expect(await res.json()).toMatchObject({ path: '/health' })
})
