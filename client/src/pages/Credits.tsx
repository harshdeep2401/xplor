// Who made the 3D furniture and textures, under which licence (P5). Public:
// CC-BY models must name their author, and the footer links here.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../services/apiClient'
import { creditsResponse, parseResponse, type CreditLine } from '../services/apiSchemas'
import { getApiErrorMessage } from '../services/errors'

// The surface textures ship with the app (public/textures/LICENSES.md).
const TEXTURES = { author: 'ambientCG', url: 'https://ambientcg.com', license: 'CC0 1.0' }

const external = { target: '_blank', rel: 'noreferrer' } as const

function Credits() {
  const [credits, setCredits] = useState<CreditLine[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    apiClient
      .get<unknown>('/assets/credits')
      .then(({ data }) => {
        const { credits } = parseResponse(creditsResponse, data, 'credits list')
        if (!cancelled) setCredits(credits)
      })
      .catch((e) => {
        if (!cancelled) setError(getApiErrorMessage(e, 'Could not load the credits.'))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-slate-800">
      <p className="mb-6">
        <Link to="/" className="text-indigo-600 hover:underline">
          ← XPLOR
        </Link>
      </p>
      <h1 className="mb-2 text-3xl font-semibold">Credits</h1>
      <p className="mb-8 text-slate-600">
        The 3D furniture and textures in XPLOR are made by these people and used under their
        licences.
      </p>

      <h2 className="mb-3 text-xl font-semibold">Furniture</h2>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!credits && !error && <p role="status">Loading…</p>}
      {credits?.length === 0 && <p>No furniture yet.</p>}
      {credits && credits.length > 0 && (
        <ul className="mb-8 space-y-4">
          {credits.map((c) => (
            <li key={`${c.url} ${c.title ?? ''} ${c.author}`}>
              <p>
                <a
                  href={c.url}
                  {...external}
                  className="font-medium text-indigo-700 hover:underline"
                >
                  {c.title ?? c.items[0]}
                </a>{' '}
                by {c.author}, licensed under{' '}
                <a href={c.licenseUrl} {...external} className="hover:underline">
                  {c.licenseName}
                </a>
              </p>
              <p className="text-sm text-slate-500">
                {c.items.length === 1 ? 'Used for: ' : `Used for ${c.items.length} items: `}
                {c.items.join(', ')}
              </p>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 text-xl font-semibold">Textures</h2>
      <p>
        Wall and floor textures by{' '}
        <a href={TEXTURES.url} {...external} className="text-indigo-700 hover:underline">
          {TEXTURES.author}
        </a>
        , {TEXTURES.license}.
      </p>
    </main>
  )
}

export default Credits
