import { describe, expect, test } from 'vitest'
import { resolveServerUrl } from './serverUrl'

describe('resolveServerUrl', () => {
  test('server paths go to the API origin', () => {
    expect(resolveServerUrl('/static/a.glb', 'http://localhost:5001/api')).toBe(
      'http://localhost:5001/static/a.glb',
    )
  })

  test('with one origin (VITE_API_URL=/api) they go to this page’s origin', () => {
    expect(resolveServerUrl('/uploads/k.png?sig=1', '/api')).toBe(
      `${window.location.origin}/uploads/k.png?sig=1`,
    )
  })

  test('absolute, blob and data URLs pass through', () => {
    for (const url of ['https://pub.r2.dev/m.glb', 'blob:x', 'data:image/png;base64,AA']) {
      expect(resolveServerUrl(url, '/api')).toBe(url)
    }
  })
})
