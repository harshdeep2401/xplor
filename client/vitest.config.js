// Vitest for the client. Same Vite config (React plugin) as the app.
//   *.test.ts   pure logic (editor geometry, schemas)
//   *.test.tsx  components, rendered in jsdom with React Testing Library; the
//               API is faked with MSW (src/test/server.ts), never the real server.
// The WebGL (3D) and Konva (2D) canvases don't render in jsdom; their logic is
// tested as pure functions instead.
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.js'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // The page lives on the fake API's origin, so jsdom's CORS checks don't
      // block MSW's responses.
      environmentOptions: { jsdom: { url: 'http://api.test/' } },
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['src/test/setup.ts'],
      // Fixed values, so tests never depend on the developer's .env.
      env: {
        VITE_API_URL: 'http://api.test/api',
        VITE_FIREBASE_API_KEY: 'test',
        VITE_FIREBASE_AUTH_DOMAIN: 'test.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'test',
        VITE_FIREBASE_APP_ID: 'test',
      },
      coverage: {
        provider: 'v8',
        include: [
          'src/components/**/*.tsx',
          'src/pages/Login.tsx',
          'src/pages/Signup.tsx',
          'src/services/**/*.ts',
          // The home document (F9): every change to a plan or scene goes through
          // it; loading, autosave and the view the project opens in.
          'src/pages/home/**/*.ts',
          // The 3D view's reconciler and placement (three.js objects, no WebGL).
          'src/editor/home3d/**/*.ts',
          // Walk mode's state: keys, looking, moving with collision (P3.2).
          'src/editor/walk/**/*.ts',
          // The catalog thumbnails' camera (P5.2); the page that renders is WebGL.
          'src/editor/catalog/thumbnailView.ts',
          // The 2D editor's pure tools, and its hooks that hold no Konva.
          'src/editor/plan2d/**/*.ts',
          'src/pages/editor2d/useSelection.ts',
          'src/pages/editor2d/useMeasureTools.ts',
        ],
        // Canvas components jsdom cannot draw: WebGL (react-three-fiber) and Konva.
        // Their logic is tested in editor/; the canvases themselves in e2e/.
        exclude: [
          '**/*.test.*',
          'src/components/Editor/EditorCanvas.tsx',
          // Walk mode's controls in the Canvas; its logic is editor/walk/walkSession.ts.
          'src/components/Editor/WalkControls.tsx',
          // The 3D test hook (e2e/perf builds only); its logic is editor/scene/probe.ts.
          'src/components/Editor/SceneProbe.tsx',
          // The 3D light and post-processing (WebGL); its values are editor/scene/lighting.ts.
          'src/components/Editor/SceneLighting.tsx',
          // Konva (2D canvas): covered by the Playwright journeys in e2e/.
          'src/components/Editor2D/PlanStage.tsx',
          'src/components/Editor2D/shapes/**',
        ],
        reporter: ['text-summary', 'text', 'html'],
        // Floors where H4 left them; raise them as tests are added, never lower them.
        thresholds: { statements: 99, branches: 94, functions: 99, lines: 99 },
      },
    },
  }),
)
