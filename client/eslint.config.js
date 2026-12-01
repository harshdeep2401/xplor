// ESLint flat config for the React client (Vite, TypeScript).
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  {
    ignores: [
      'dist',
      'node_modules',
      'coverage',
      'playwright-report',
      'test-results',
      // three's Basis transcoder and Draco decoder, copied as is (see .prettierignore).
      'public/basis',
      'public/draco',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      'src/**/*.{ts,tsx}',
      'e2e/**/*.ts',
      'perf/**/*.ts',
      'catalog/**/*.ts',
      'playwright.config.ts',
      'playwright.perf.config.ts',
      'playwright.catalog.config.ts',
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // These three only matter with the React Compiler, which this app doesn't
      // use. The 3D editor mutates three.js objects by design, and loading data
      // in an effect is the plain-React pattern here.
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-floating-promises': [
        'error',
        // react-router's navigate() only returns a promise for data routers.
        {
          allowForKnownSafeCalls: [
            { from: 'package', package: 'react-router', name: 'NavigateFunction' },
          ],
        },
      ],
      // onClick={async () => ...} is fine; promises in conditions are not.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      eqeqeq: ['error', 'smart'],
      'no-console': 'warn',
    },
  },
  {
    // Tests spy on and assert about console output.
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'e2e/**', 'perf/**', 'catalog/**'],
    rules: { 'no-console': 'off' },
  },
  {
    // Playwright fixtures hand values over with a function named `use`,
    // which isn't React's use() hook.
    files: ['e2e/**', 'perf/**', 'catalog/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    files: ['*.js', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  prettier,
)
