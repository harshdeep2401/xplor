import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cachedSketchfab,
  fetchSketchfabModel,
  sketchfabCredit,
  sketchfabLicense,
  type SketchfabInfo,
} from './sketchfab'

const UID = '0123456789abcdef0123456789abcdef'
const info = (over: Partial<SketchfabInfo> = {}): SketchfabInfo => ({
  uid: UID,
  name: 'Toilet',
  isDownloadable: true,
  viewerUrl: `https://sketchfab.com/3d-models/toilet-${UID}`,
  faceCount: 10_000,
  user: { username: 'maker', displayName: 'A Maker' },
  license: { slug: 'by', url: 'http://creativecommons.org/licenses/by/4.0/' },
  ...over,
})

const GLB = 'glTF-binary-bytes'

// A fake Sketchfab: model info, the download links (token required) and the file.
function stubSketchfab(model: SketchfabInfo, glbSize = GLB.length) {
  const calls: { url: string; auth?: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push({ url, auth: init?.headers?.Authorization })
      if (url.endsWith(`/models/${UID}`)) return new Response(JSON.stringify(model))
      if (url.endsWith(`/models/${UID}/download`)) {
        if (init?.headers?.Authorization !== 'Token secret') {
          return new Response('', { status: 401 })
        }
        return new Response(
          JSON.stringify({ glb: { url: 'https://files.test/model.glb', size: glbSize } }),
        )
      }
      if (url === 'https://files.test/model.glb') return new Response(GLB)
      return new Response('', { status: 404 })
    }),
  )
  return calls
}

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-sketchfab-'))

describe('Sketchfab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('allows CC0 and CC-BY only, with the licence version', () => {
    expect(sketchfabLicense({ slug: 'cc0' })).toBe('CC0-1.0')
    expect(
      sketchfabLicense({ slug: 'by', url: 'http://creativecommons.org/licenses/by/4.0/' }),
    ).toBe('CC-BY-4.0')
    expect(
      sketchfabLicense({ slug: 'by', url: 'http://creativecommons.org/licenses/by/3.0/' }),
    ).toBe('CC-BY-3.0')
    for (const slug of ['by-nc', 'by-nd', 'by-sa', 'by-nc-sa', 'st', 'ed']) {
      expect(sketchfabLicense({ slug })).toBeNull()
    }
    expect(sketchfabLicense(null)).toBeNull()
  })

  it('credits the author by display name, with the model page', () => {
    expect(sketchfabCredit(info())).toEqual({
      title: 'Toilet',
      author: 'A Maker',
      license: 'CC-BY-4.0',
      url: `https://sketchfab.com/3d-models/toilet-${UID}`,
    })
    expect(sketchfabCredit(info({ user: { username: 'maker' } })).author).toBe('maker')
    expect(() => sketchfabCredit(info({ license: { slug: 'by-nc' } }))).toThrow(
      'only CC0 and CC-BY are allowed',
    )
  })

  it('downloads once with the token, then builds from the kept copy only', async () => {
    const calls = stubSketchfab(info())
    const dir = tempDir()
    const first = await fetchSketchfabModel(UID, dir, 'secret')
    expect(fs.readFileSync(first.file, 'utf8')).toBe(GLB)
    expect(first.credit.license).toBe('CC-BY-4.0')
    // The token goes to Sketchfab's download call only, not to the file's host.
    expect(calls.map((c) => [new URL(c.url).hostname, c.auth ?? null])).toEqual([
      ['api.sketchfab.com', null],
      ['api.sketchfab.com', 'Token secret'],
      ['files.test', null],
    ])
    const record = cachedSketchfab(dir)!.record
    expect(record).toMatchObject({ uid: UID, bytes: GLB.length, faceCount: 10_000 })

    calls.length = 0
    const again = await fetchSketchfabModel(UID, dir, undefined)
    expect(calls).toEqual([])
    expect(again).toEqual(first)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('refuses a changed kept copy', async () => {
    stubSketchfab(info())
    const dir = tempDir()
    await fetchSketchfabModel(UID, dir, 'secret')
    fs.writeFileSync(path.join(dir, 'model.glb'), 'changed')
    expect(() => cachedSketchfab(dir)).toThrow('does not match its source.json')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('refuses a forbidden licence, a model not downloadable, no token, a short file', async () => {
    const dir = tempDir()
    stubSketchfab(info({ license: { slug: 'by-nc' } }))
    await expect(fetchSketchfabModel(UID, dir, 'secret')).rejects.toThrow('only CC0 and CC-BY')
    stubSketchfab(info({ isDownloadable: false }))
    await expect(fetchSketchfabModel(UID, dir, 'secret')).rejects.toThrow('not downloadable')
    stubSketchfab(info())
    await expect(fetchSketchfabModel(UID, dir, undefined)).rejects.toThrow('SKETCHFAB_API_TOKEN')
    await expect(fetchSketchfabModel(UID, dir, 'wrong')).rejects.toThrow('401')
    stubSketchfab(info(), GLB.length + 5)
    await expect(fetchSketchfabModel(UID, dir, 'secret')).rejects.toThrow('expected')
    expect(fs.readdirSync(dir)).toEqual([])
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
