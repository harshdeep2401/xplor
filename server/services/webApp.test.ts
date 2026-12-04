import fs from 'fs'
import os from 'os'
import path from 'path'
import express from 'express'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { clientApp, cspDirectives } from './webApp'

describe('cspDirectives', () => {
  test('allows the catalog, the storage endpoint and the Firebase project, nothing else', () => {
    const d = cspDirectives({
      catalogUrl: 'https://pub-abc.r2.dev/catalog/v1',
      storageUrl: 'https://acct.r2.cloudflarestorage.com',
      firebaseProjectId: 'xplor-123',
      production: true,
    })
    expect(d.imgSrc).toEqual(
      expect.arrayContaining(['https://pub-abc.r2.dev', 'https://acct.r2.cloudflarestorage.com']),
    )
    expect(d.connectSrc).toEqual(
      expect.arrayContaining(['https://pub-abc.r2.dev', 'https://acct.r2.cloudflarestorage.com']),
    )
    expect(d.frameSrc).toContain('https://xplor-123.firebaseapp.com')
    // WebAssembly and the KTX2 transcoder's new Function() for the 3D
    // decoders, but never inline scripts or other script hosts.
    expect(d.scriptSrc).toEqual([
      "'self'",
      "'wasm-unsafe-eval'",
      "'unsafe-eval'",
      'https://apis.google.com',
    ])
    expect(d.workerSrc).toContain('blob:')
    expect(d.upgradeInsecureRequests).toEqual([])
  })

  test('without the optional sources: only self and the fixed hosts; http allowed outside production', () => {
    const d = cspDirectives({ production: false })
    expect(d.frameSrc).toEqual(["'self'", 'https://accounts.google.com'])
    expect(d.imgSrc?.some((s) => s.includes('r2'))).toBe(false)
    expect(d.upgradeInsecureRequests).toBeNull()
  })
})

describe('clientApp', () => {
  let dir: string
  const app = express()

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-client-'))
    fs.mkdirSync(path.join(dir, 'assets'))
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>XPLOR</title>')
    fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)')
    fs.writeFileSync(path.join(dir, 'favicon.svg'), '<svg/>')
    app.use(clientApp(dir))
    app.get('/live', (_req, res) => res.json({ status: 'ok' }))
    app.use((_req, res) => res.status(404).json({ code: 'ROUTE_NOT_FOUND' }))
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  test('the app’s pages get index.html, never cached', async () => {
    for (const page of ['/', '/dashboard', '/editor/abc']) {
      const res = await request(app).get(page).set('Accept', 'text/html').expect(200)
      expect(res.text).toContain('<title>XPLOR</title>')
      expect(res.headers['cache-control']).toBe('no-cache')
    }
  })

  test('hashed build files are cached for a year, others for a day', async () => {
    const js = await request(app).get('/assets/index-abc123.js').expect(200)
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    const icon = await request(app).get('/favicon.svg').expect(200)
    expect(icon.headers['cache-control']).toBe('public, max-age=86400')
  })

  test('server paths and non-page requests are left to the server', async () => {
    await request(app).get('/api/nope').set('Accept', 'text/html').expect(404)
    await request(app).get('/static/x.glb').set('Accept', 'text/html').expect(404)
    await request(app).get('/uploads/k').set('Accept', 'text/html').expect(404)
    expect((await request(app).get('/live').expect(200)).body).toEqual({ status: 'ok' })
    await request(app).get('/missing.js').set('Accept', 'application/javascript').expect(404)
    await request(app).post('/dashboard').set('Accept', 'text/html').expect(404)
  })

  test('refuses a folder without a build', () => {
    expect(() => clientApp(os.tmpdir() + '/no-such-build')).toThrow(/build the client first/)
  })
})
