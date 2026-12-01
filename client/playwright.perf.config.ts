// Measurements of the 3D view (P2), not tests: run on purpose, never in
// `npm run e2e` or CI. Same servers, test database and fake AI service as
// the e2e config (playwright.config.ts). Results go to perf/results/
// (gitignored); the numbers that matter are copied into
// docs/plans/continue-p2.md.
//
//   npm run perf:3d         frame rate on THIS machine's GPU, Chrome headed with
//                           vsync and the frame cap off (else it just reports
//                           the screen's refresh rate)
//   npm run perf:stability  is the 3D view's picture the same every time in
//                           headless Chrome? (GPU and software rendering)
//   npx playwright test -c playwright.perf.config.ts --project=walk-look
//                           walk mode's shots and brightness (P3.3)
//   npx playwright test -c playwright.perf.config.ts --project=load
//                           furniture download and load time (P5.0)
import { defineConfig, devices } from '@playwright/test'
import e2e from './playwright.config'

const chrome = { ...devices['Desktop Chrome'], channel: 'chrome' }

export default defineConfig({
  ...e2e,
  testDir: './perf',
  retries: 0,
  timeout: 180_000,
  reporter: [['list']],
  use: { ...e2e.use, trace: 'off', screenshot: 'off' },
  projects: [
    {
      name: 'fps',
      testMatch: 'fps.spec.ts',
      use: {
        ...chrome,
        headless: false,
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
        launchOptions: { args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] },
      },
    },
    {
      // A laptop-like high-DPI screen: 1.5 × as many pixels per side.
      name: 'fps-hidpi',
      testMatch: 'fps.spec.ts',
      use: {
        ...chrome,
        headless: false,
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1.5,
        launchOptions: { args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] },
      },
    },
    {
      name: 'stability-gpu',
      testMatch: 'stability.spec.ts',
      use: { ...chrome, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
    },
    {
      // Walk mode's look at eye height (P3.3): shots and brightness.
      name: 'walk-look',
      testMatch: 'walkLook.spec.ts',
      use: { ...chrome, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
    },
    {
      // Furniture download and load time of the realism scene (P5.0).
      name: 'load',
      testMatch: 'load.spec.ts',
      use: { ...chrome, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
    },
    {
      name: 'stability-swiftshader',
      testMatch: 'stability.spec.ts',
      use: {
        ...chrome,
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
})
