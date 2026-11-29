import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'

// Source maps for error reports (src/services/errorReporting): when the build
// has Sentry credentials (SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT: set
// them where the deployed build runs, never as VITE_ variables), the build
// makes hidden source maps, uploads them to Sentry and deletes them, so they
// are never served. Without them, the build is unchanged.
const sentry = process.env.SENTRY_AUTH_TOKEN
  ? sentryVitePlugin({
      authToken: process.env.SENTRY_AUTH_TOKEN,
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      release: { name: process.env.SENTRY_RELEASE },
      sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
      telemetry: false,
    })
  : null

export default defineConfig({
  plugins: [react(), ...(sentry ? [sentry] : [])],
  // @xplor/home (shared/home, linked as source) has its own node_modules; use
  // the app's copy of shared libraries so the bundle carries one of each.
  resolve: { dedupe: ['zod'] },
  build: {
    sourcemap: sentry ? 'hidden' : false,
    // Pages are loaded on first visit (src/App.tsx), so the entry stays small.
    // The largest chunk is three.js's core (~720 kB, one module that can't be
    // split), downloaded only by the 3D editor; warn about anything bigger.
    chunkSizeWarningLimit: 800,
  },
})
