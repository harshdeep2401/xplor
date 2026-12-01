// The asset pipeline's thumbnail step (P5.2), not a test suite: run by the
// server's `npm run catalog:build`, which sets CATALOG_OUT (its output folder)
// and CATALOG_SLUGS. Only the Vite dev server is started (no API, no
// database): it serves catalog-thumbnail.html, which renders each built model
// through the editor's loader in Chrome.
//
//   npm run catalog:thumbnails
import { defineConfig, devices } from '@playwright/test'

const PORT = 5274

export default defineConfig({
  testDir: './catalog',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', screenshot: 'off' },
  projects: [
    {
      name: 'thumbnails',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', deviceScaleFactor: 1 },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/catalog-thumbnail.html`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
