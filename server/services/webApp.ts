// The built client, served by this server (CLIENT_DIR) so app and API share one
// origin: the session cookie stays SameSite=Lax and no custom domain is needed.
// Also the page's Content Security Policy: only what the app really loads.
import fs from 'fs'
import path from 'path'
import express, { type RequestHandler, type Router } from 'express'

export type CspSources = {
  // The public furniture catalog (models, thumbnails), e.g. https://pub-….r2.dev
  catalogUrl?: string
  // R2's S3 endpoint: signed links to private uploads (trace image, models).
  storageUrl?: string
  // Google sign-in's popup and iframe live on <project>.firebaseapp.com.
  firebaseProjectId?: string
  // Development serves over http: no upgrade-insecure-requests there.
  production: boolean
}

const origin = (url: string | undefined): string[] => (url ? [new URL(url).origin] : [])

// Directives for helmet. Why each one is there:
// - 'wasm-unsafe-eval': the 3D decoders (Draco, Basis/KTX2, meshopt) are
//   WebAssembly. 'unsafe-eval': the Basis (KTX2) transcoder is built with
//   Emscripten's embind, which makes its bindings with new Function() when it
//   starts (measured 2026-12-05: without it every compressed texture fails).
//   Inline scripts stay blocked and scripts load only from this origin and
//   Google's sign-in, so injected markup still can't run code.
// - worker-src blob: Draco and KTX2 decode in workers built from blobs.
// - blob:/data: images and fetches: glTF files carry embedded textures.
// - Firebase: the Google popup loads apis.google.com and an iframe on the
//   project's firebaseapp.com, and swaps tokens on googleapis.com.
// - Sentry: error reports go to its ingest hosts (off unless VITE_SENTRY_DSN).
export function cspDirectives(s: CspSources): Record<string, string[] | null> {
  const files = [...origin(s.catalogUrl), ...origin(s.storageUrl)]
  const firebaseApp = s.firebaseProjectId ? [`https://${s.firebaseProjectId}.firebaseapp.com`] : []
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'wasm-unsafe-eval'", "'unsafe-eval'", 'https://apis.google.com'],
    workerSrc: ["'self'", 'blob:'],
    imgSrc: ["'self'", 'data:', 'blob:', ...files, 'https://lh3.googleusercontent.com'],
    connectSrc: [
      "'self'",
      'data:',
      'blob:',
      ...files,
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://www.googleapis.com',
      'https://apis.google.com',
      'https://*.ingest.sentry.io',
      'https://*.ingest.us.sentry.io',
      'https://*.ingest.de.sentry.io',
    ],
    frameSrc: ["'self'", ...firebaseApp, 'https://accounts.google.com'],
    upgradeInsecureRequests: s.production ? [] : null,
  }
}

// Paths that belong to the server, never to the app's router.
const SERVER_PATHS = /^\/(api|uploads|static)(\/|$)|^\/(live|ready)$/

// Static files from dir, then index.html for any other page address the app's
// router handles (/dashboard, /editor/:id...). Vite's hashed files (assets/)
// are cached for a year; index.html never, so a deploy is seen at once.
export function clientApp(dir: string): Router {
  const index = path.join(dir, 'index.html')
  if (!fs.existsSync(index)) {
    throw new Error(`CLIENT_DIR has no index.html (${dir}): build the client first`)
  }
  const router = express.Router()
  router.use(
    express.static(dir, {
      index: false,
      maxAge: '1d',
      setHeaders: (res, file) => {
        if (file.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      },
    }),
  )
  const page: RequestHandler = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    if (SERVER_PATHS.test(req.path) || !req.accepts('html')) return next()
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(index)
  }
  router.use(page)
  return router
}
