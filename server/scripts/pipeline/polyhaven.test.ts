import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchPolyInfo,
  fetchPolyModel,
  gltfDownloads,
  polyCredit,
  polySize,
  type PolyFiles,
} from './polyhaven'

const md5 = (s: string) => crypto.createHash('md5').update(s).digest('hex')
const entry = (url: string, body: string) => ({ url, size: body.length, md5: md5(body) })

const BODIES: Record<string, string> = {
  'https://dl.test/sofa_1k.gltf': '{"asset":{"version":"2.0"}}',
  'https://dl.test/sofa.bin': 'BIN',
  'https://dl.test/diff.jpg': 'JPG',
}
const files = (include: Record<string, ReturnType<typeof entry>>): PolyFiles => ({
  gltf: {
    '1k': {
      gltf: {
        ...entry('https://dl.test/sofa_1k.gltf', BODIES['https://dl.test/sofa_1k.gltf']),
        include,
      },
    },
  },
})
const sofaFiles = files({
  'sofa.bin': entry('https://dl.test/sofa.bin', 'BIN'),
  'textures/diff.jpg': entry('https://dl.test/diff.jpg', 'JPG'),
})

describe('Poly Haven', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the .gltf of the resolution and everything it includes', () => {
    expect(gltfDownloads('sofa', sofaFiles).map((d) => d.path)).toEqual([
      'sofa_1k.gltf',
      'sofa.bin',
      'textures/diff.jpg',
    ])
    expect(() => gltfDownloads('sofa', sofaFiles, '4k')).toThrow('no 4k glTF (has: 1k)')
    const evil = files({ '../../x.bin': entry('https://dl.test/sofa.bin', 'BIN') })
    expect(() => gltfDownloads('sofa', evil)).toThrow('unsafe file path')
  })

  it('credits the authors, CC0, with the asset page', () => {
    const info = { name: 'Sofa 02', authors: { 'A. Person': 'All', 'B. Person': 'Textures' } }
    expect(polyCredit('sofa_02', info)).toEqual({
      title: 'Sofa 02',
      author: 'A. Person, B. Person',
      license: 'CC0-1.0',
      url: 'https://polyhaven.com/a/sofa_02',
    })
    expect(polyCredit('x', { name: 'X', authors: {} }).author).toBe('Poly Haven')
  })

  it('turns the stated size (mm, Blender axes) into metres on ours', () => {
    expect(polySize({ name: 'S', authors: {}, dimensions: [1807, 818, 709] })).toEqual({
      x: 1.807,
      y: 0.709,
      z: 0.818,
    })
    expect(polySize({ name: 'S', authors: {} })).toBeNull()
  })

  it('downloads, checks the md5 and reuses what is already there', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url)
        if (url.endsWith('/files/sofa')) return new Response(JSON.stringify(sofaFiles))
        if (url.endsWith('/info/sofa')) {
          return new Response(JSON.stringify({ name: 'Sofa', authors: { A: 'All' } }))
        }
        return url in BODIES ? new Response(BODIES[url]) : new Response('no', { status: 404 })
      }),
    )
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-poly-'))
    const gltf = await fetchPolyModel('sofa', dir)
    expect(gltf).toBe(path.join(dir, 'sofa_1k.gltf'))
    expect(fs.readFileSync(path.join(dir, 'textures', 'diff.jpg'), 'utf8')).toBe('JPG')
    expect(calls).toHaveLength(4)

    calls.length = 0
    await fetchPolyModel('sofa', dir)
    expect(calls).toEqual(['https://api.polyhaven.com/files/sofa'])

    expect((await fetchPolyInfo('sofa')).name).toBe('Sofa')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('refuses a download whose md5 is wrong, and a failed request', async () => {
    const wrong = files({ 'sofa.bin': entry('https://dl.test/sofa.bin', 'OTHER') })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/files/sofa')) return new Response(JSON.stringify(wrong))
        return url in BODIES ? new Response(BODIES[url]) : new Response('no', { status: 404 })
      }),
    )
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-poly-'))
    await expect(fetchPolyModel('sofa', dir)).rejects.toThrow('md5 does not match')
    await expect(fetchPolyInfo('missing')).rejects.toThrow('404')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
