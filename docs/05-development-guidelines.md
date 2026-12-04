# XPLOR — Development Guidelines

> **Type:** Foundational document. The **engineering hygiene contract** every contributor follows: git
> workflow, commit conventions, code style, secrets handling, testing, and the basics. It is
> **timeless** — it defines how we work, not what is currently done.

---

## 1. Git Workflow — Trunk-Based

We use **trunk-based development** with short-lived branches and pull requests.

- **`main` is always releasable.** It is protected: **no direct pushes.** Every change lands via PR.
- **Branch off `main`, merge back to `main`.** Branches are **short-lived** (hours to a few days). Long
  divergence causes painful merges — split the work smaller instead.
- **One PR = one focused change.** If you can't describe it in a sentence, it's too big.
- **Rebase or merge `main` into your branch** before opening/updating a PR so it merges cleanly.
- **Squash-merge** PRs into `main` so history stays a clean series of feature-sized commits.
- Delete the branch after merge.

> We deliberately avoid long-lived integration branches. Integrate small and often against `main`.

### Branch naming
```
<type>/<short-kebab-summary>          e.g.  feat/scene-versioning
<type>/<issue-id>-<short-summary>     e.g.  fix/142-saveproject-ownership
```
`type` matches the commit types below (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`).

---

## 2. Commit Conventions — Conventional Commits

Every commit message follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <imperative summary>

<optional body — what & why, not how>

<optional footer — BREAKING CHANGE:, Refs #123>
```

**Types:** `feat` · `fix` · `chore` · `docs` · `refactor` · `test` · `perf` · `build` · `ci`.

**Rules:**
- Summary in the **imperative mood**, ≤ ~72 chars, no trailing period. ("add scene versioning", not
  "added" / "adds".)
- **Atomic commits** — one logical change each. Don't mix a refactor with a feature.
- Scope is the area touched: `feat(2d-editor): …`, `fix(auth): …`, `chore(deps): …`.
- Breaking changes: add `!` after the type/scope **and** a `BREAKING CHANGE:` footer.

**Examples**
```
feat(scenes): add optimistic version save with 409 on stale baseVersion
fix(projects): enforce ownership check on PUT /projects/:id
docs(contracts): document canvas-v2 wall segment shape
chore(deps): bump prisma to 6.4.1
```

---

## 3. Pull Requests

- **Keep them small.** Small PRs get reviewed faster and break less.
- **Every PR needs a description:** what changed, why, and how it was tested. Link the issue (`Refs #…`).
- **At least one review approval** before merge.
- **CI must be green** before merge — no merging red or "will fix after."
- No merging your own PR without review unless the repo is a solo phase and it's explicitly agreed.

### PR checklist (put in the PR template)
- [ ] Scoped to one change; title is a Conventional-Commit summary.
- [ ] Acceptance criteria for the feature are met (see `04-feature-specification.md`).
- [ ] Input validation + authorization/ownership are in place where relevant.
- [ ] Tests added/updated; the full suite passes locally.
- [ ] Lint passes; no stray `console.log`/debug prints.
- [ ] No secrets, `.env`, `node_modules`, `venv`, or build output committed.
- [ ] `.env.example` updated if new config was introduced.
- [ ] Docs updated if behavior/architecture changed (foundational docs) — **status changes go in a
      status report, not the foundational docs.**

---

## 4. Code Style & Quality

- **Linting is the source of truth.** JS/TS: ESLint (+ Prettier). Python: Ruff (lint + format, line
  width 120) and mypy (strict for `app/` and `eval/`), configured in `Ai-service/pyproject.toml`. CI runs
  them; fix warnings, don't suppress them without a reason.
- **One command before every commit:** `npm run check` in `client/` and in `server/` runs typecheck,
  ESLint, the Prettier check and the tests — the same steps CI runs. `npm run lint:fix` and
  `npm run format` fix what can be fixed automatically.
- **The setup:** one Prettier config for the repo (`.prettierrc.json`: single quotes, no semicolons,
  width 100, LF line endings — `.gitattributes` keeps LF on Windows checkouts); an ESLint flat config per
  package (`eslint.config.*`, typescript-eslint, plus the React hooks rules in the client). Beyond the
  defaults it rejects un-awaited promises (`void` a fire-and-forget call on purpose), `any`, `==`, and
  value imports used only as types. TypeScript runs `strict` plus `noUnusedLocals`,
  `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride` (and `noImplicitReturns` in
  the client). Prefix an intentionally unused parameter with `_`.
- **A rule switched off needs a reason** written next to it — in the config, or in an
  `// eslint-disable-next-line <rule>` comment that says why.
- **Formatting is automated** — never hand-format; never mix a formatting sweep into a feature PR.
- **Naming:** clear and consistent. Match the surrounding code's conventions.
- **File & import casing must match on disk exactly.** macOS is case-insensitive but **Linux/CI is
  not** — `import './authService'` must match a file literally named `authService.js`. Mismatches that
  "work locally" will break the build.
- **No hardcoded hosts/URLs.** Read base URLs and endpoints from environment/config, never inline
  `http://localhost:...` in application code.
- **No dead code.** Remove obsolete/legacy files rather than leaving them orphaned in the tree.
- **Handle errors explicitly.** Don't swallow failures silently; surface actionable messages.
- **Server errors are thrown, and answered in one place.** Controllers and middleware `throw` an error
  from `server/errors/` (`BadRequestError`, `UnauthorizedError`, `NotFoundError`, `ConflictError`,
  `PayloadTooLargeError`, `UnprocessableError`, `ServiceUnavailableError`); Express 5 forwards thrown
  and rejected async errors to `middleware/errorHandler.ts`, which sends
  `{ message, code, details? }`. No `try/catch` just to send a 500, and no `res.status(4xx/5xx)` in
  controllers. Library errors (Zod, multer, bad JSON, Prisma P2025/P2002) are mapped there too;
  anything else is a 500 whose real message only appears outside production.
  - `message` is for the user (a sentence); `code` is stable UPPER_SNAKE_CASE the client may branch
    on (`getApiErrorCode` in `client/src/services/errors.ts`) — add a new code rather than reword a
    message the client depends on.
  - **401 means "not signed in" only** — the client signs the user out on it. Someone else's project or
    job is a **404** (`services/access.ts`: `getOwnedProject`, `assertOwnsProject`, `getOwnedJob`),
    so other users' ids are never confirmed.
- **Client render crashes** are caught by `components/ErrorBoundary.tsx` (around all routes; navigating
  clears it). Errors in handlers and async code still go to a toast.
- **Validate everything that crosses a boundary, with Zod.**
  - *Server input:* each route declares its params / query / body schemas (`server/schemas/*.ts`) and
    runs `validate({ params, query, body })` before the handler, which then gets typed, cleaned input
    (`Request<Params, unknown, Body>` with the `z.infer` types). Messages in user-facing schemas are full
    sentences: the first one is shown to the user. Failures answer 400 with
    `{ message, code: 'VALIDATION_FAILED', details: [{ path, message }] }`.
  - *Contracts stay JSON Schema* (`contracts/`, checked by Ajv) because the Python service shares them;
    `contract(validateX, 'name')` in `schemas/common.ts` plugs one into a Zod schema. Their **TypeScript
    types are generated**, never hand-written: `npm run contracts:types` (server) writes `contracts/ts/*.ts`
    (committed; don't edit). The server imports them through `services/converter/types.ts`, the client
    through `src/types/contracts.ts`. After changing a schema, regenerate; `npm run check` and CI fail
    if you forget. Editor-only working types (e.g. `EditorElement`) aren't contracts and stay separate.
  - *Other inputs:* the AI service's response, the furniture catalog file and `Asset.metadata` rows are
    parsed with Zod too.
  - *Client:* responses the editors depend on are checked with `parseResponse(schema, data, what)` from
    `services/apiSchemas.ts`; keep those schemas in step with the server types they mirror, and where a
    shape is part of a contract, tie it to the generated type with `satisfies z.ZodType<T>`.
- **UI (client):**
  - **Tell the user, not the console.** Any user action that fails shows a toast:
    `toast.error(getApiErrorMessage(err, 'Could not …'))` from `components/toast/toast.ts`
    (`toast.success` / `toast.info` too). Pass an `id` for something that can repeat (e.g. autosave), so it
    replaces itself instead of stacking. Form validation errors stay inline on the form.
  - **Use the shared pieces** in `components/ui/`: `Button` (`primary` / `secondary` / `ghost` / `danger`,
    `loading`), `Modal` (Esc / click-outside close, `busy`), `Field` (labelled input). Style links that look
    like buttons with `buttonClass(...)`.
  - **Colours come from the design tokens** in `styles/tokens.css`: Tailwind classes (`bg-surface`,
    `text-muted`, `border-line`, `bg-primary`…) or `rgb(var(--color-…))` in CSS. No new hard-coded hex
    colours. Tailwind's preflight is off, so add `border-solid` next to `border`.
  - **Icons are `lucide-react`**, not emoji.

---

## 5. Secrets & Configuration

- **Never commit secrets.** No real `.env`, keys, tokens, or credentials in the repo — ever. `.gitignore`
  excludes `.env` files; keep it that way.
- **Every service ships a committed `.env.example`** listing all required variable **names** (no values).
  Update it in the same PR that adds new config.
- **Config comes from environment variables**, injected via the host dashboard (Vercel/Render) in
  deployed environments and a local `.env` in development.
- **The server reads config only through `server/config/env.ts`**, which declares every variable with
  a Zod schema (types, defaults, production-only rules) and stops start-up with a message naming any bad
  value. Add a new variable there and to `.env.example`, never as a stray `process.env.X`.
- **If a secret is ever committed or leaked, rotate it immediately** — deleting the commit is not enough.

### Logging (server)

- **Log through `server/config/logger.ts` (pino), never `console`** — ESLint rejects `console` in server
  code (scripts and tests excepted). Inside a request use `req.log`, which carries the request id.
  Write `logger.info({ jobId, ms }, 'What happened')`: facts in the object, a short sentence as the
  message.
- Every request gets one line (method, full path, status, time, user id) at `info`, 4xx at `warn`, 5xx
  at `error` with the stack. Health probes aren't logged. Every response carries **`X-Request-Id`**
  (a caller may send its own); ask users for it when they report a problem.
- **Never log secrets or personal data**: passwords, tokens, `Authorization`/cookie headers and keys are
  redacted (`REDACT_PATHS`), but don't log request bodies, emails or whole user rows in the first place.
- Development prints readable lines; production (the Docker image sets `NODE_ENV=production`) prints
  JSON. `LOG_LEVEL` picks the level; tests are silent.

### Error tracking (Sentry)

- **Off unless a DSN is set:** `SENTRY_DSN` (server), `VITE_SENTRY_DSN` (client). Without one nothing
  leaves the machine and the code paths are no-ops, so development and tests need no account.
- **Server** (`server/services/errorTracking/`): `initErrorTracking()` runs first in `server.ts`.
  `reportError(err, { requestId, userId, tags })` is for errors nobody expected: `errorHandler` reports
  every **5xx** (never 4xx: those are the user's mistakes) tagged `request_id` = the response's
  `X-Request-Id`; the job worker reports failures that aren't a `PermanentJobError` (a bad image is not
  a bug; the AI service being unreachable after every retry is); failed emails and file deletions are
  reported too. Sentry's own handlers catch uncaught exceptions and unhandled rejections; `server.ts`
  flushes before exiting. When you `logger.error` something unexpected, `reportError` it as well.
- **Client** (`client/src/services/errorReporting/`): `initErrorReporting()` in `main.tsx` loads the
  SDK on demand (it is not in the entry chunk). The `ErrorBoundary` reports render crashes; Sentry's
  global handlers catch the rest. `apiClient` turns failed calls into breadcrumbs with their request id.
  Errors that become a toast are expected and not reported.
- **Scrubbing** (`scrub.ts`, one copy per package, kept in step): the user is an **id only**; cookies,
  request bodies, query strings and all but a few headers are dropped; keys naming a secret are
  redacted; emails and `?sig=`/`?token=` values in any text are masked; console breadcrumbs are off.
  Never put personal data into `tags` or `extra` on purpose.
- **Source maps:** the client build uploads them when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and
  `SENTRY_PROJECT` are set in the environment of **the build that is deployed** (they are build-time
  only, never `VITE_`), then deletes the `.map` files so they are not served. The server runs with `tsx`,
  whose stack traces already point at the `.ts` sources: nothing to upload.

### Audit trail

- `server/services/audit.ts`: `recordAudit(req, { action, userId, metadata })` writes an `AuditLog` row
  with the IP address and user agent. Actions: `auth.register`, `auth.login`, `auth.login_failed`
  (`metadata.reason`), `auth.google_login`, `auth.logout`, `auth.password_reset_requested`,
  `auth.password_reset`, `auth.email_verified`, `account.deleted`, `user.role_changed` (from
  `npm run user:role`, no IP).
- Never store emails, passwords, tokens or bodies there; the user is an id. Writing it never fails a
  request (the error is logged and reported). A deleted user's rows keep `userId = null`
  (`account.deleted` keeps the old id in `metadata.deletedUserId`).
- Rows older than `AUDIT_RETENTION_DAYS` (default 90) are deleted at start-up and daily (`server.ts`).
  There is no viewer yet: query the table.

### Security (server)

- **Headers:** helmet on every response (nosniff, frame protection, HSTS, CSP, no `X-Powered-By`). Files
  are readable cross-origin so the client can load models and thumbnails; CORS still decides who may
  call the API.
- **One origin in production (P7):** with `CLIENT_DIR` the server serves the built client too
  (`services/webApp.ts`: static files, `index.html` for the app's pages, hashed `assets/` cached a
  year, `index.html` never), so the cookie stays `SameSite=Lax` without a custom domain. Deployment:
  `render.yaml` + `docs/guides/deploy-render.md`.
  - **CSP** (`cspDirectives`): only this origin, the catalog (`CATALOG_PUBLIC_URL`), R2's endpoint,
    Firebase sign-in and Sentry. `'wasm-unsafe-eval'` + `worker-src blob:` for the Draco / KTX2 /
    meshopt decoders, and `'unsafe-eval'` because the Basis (KTX2) transcoder's embind bindings use
    `new Function()` (measured: without it every compressed texture fails). No `'unsafe-inline'`
    scripts. A new external host must be added there or the browser refuses it.
  - **Opener policy** `same-origin-allow-popups`: the Google sign-in popup reports back to the page.
- **Rate limits** (`middleware/security.ts`): all of `/api` (600 / 5 min per user or IP), failed sign-ins
  (10 / 15 min), mail-sending requests (5 / hour), floor-plan detection (20 / hour), other uploads (120 / 15 min). Over the limit → `429
  RATE_LIMITED` with `Retry-After`. Behind a proxy, set **`TRUST_PROXY`** or every user shares the
  proxy's allowance. `RATE_LIMIT=off` is refused in production.
  - The counts live in memory by default (each process has its own). With more than one server
    process, set `RATE_LIMIT_STORE=redis` and `REDIS_URL` (any Redis; `rediss://` for TLS) so they share
    one count (`services/rateLimitStore.ts`, one key prefix per limiter). If Redis is unreachable, each
    process falls back to counting in memory until it is back: limits get looser, never switched off,
    and requests never wait on Redis.
- **Uploads:** type allow-lists per route, size limits, and `checkFileContent` checks the file's first
  bytes really are PNG / JPEG / WEBP / GLB / DXF (ASCII DXF starts with group code 0 and
  `SECTION`). Storage keys can't escape `UPLOAD_DIR`. JSON bodies are capped at 2 MB.
- **CAD import (DXF, P1.4)** `POST /api/projects/:id/import-dxf` (multipart `file`, 30 MB): parsed in
  memory with the `dxf` package and never stored. `services/dxf/`: `read.ts` (file → line segments,
  one record per block INSERT, texts; the package's untyped output is checked with Zod, its types
  are declared in `types/dxf.d.ts`), `summary.ts` (layers + guessed roles + units from `$INSUNITS`
  or the drawing's size), `build.ts` (metres, y flipped; wall face pairs → centre lines as thick as
  the gap; single lines get 0.25 m on the outer edge, 0.12 m inside; gaps at doors / windows
  bridged; then the image import's bridge at 100 px/m: weld, split, attach and fit openings,
  `legacyToHome`). Without a `mapping` field the endpoint only answers with the summary; with one
  it imports into an empty project (409 `PROJECT_NOT_EMPTY`). Binary DXF and DWG are refused with
  a sentence saying how to export ASCII DXF. Tests write their DXFs as text
  (`services/dxf/testing.ts`): no real CAD export has been tested yet.
- **Auth** (`controllers/authController.ts`, `accountController.ts`, `middleware/authMiddleware.ts`):
  - The session is an **httpOnly cookie** (`xplor_session`, `services/sessionCookie.ts`), never in a
    response body or `localStorage`; page scripts can't read it. The cookie is `Secure` in production,
    `SameSite` from `COOKIE_SAME_SITE` (default `lax`: the app and API must be on the same *site*, e.g.
    `app.x.com` + `api.x.com`; use `none` only for different sites). Bearer headers are not accepted.
  - The token is an HS256 JWT (`services/tokens.ts`) with a per-token id (`jti`) and the user's
    `tokenVersion`. It lasts 7 days and `protect` re-issues it once it is older than a day (sliding
    session). **Logout** revokes that token's `jti` (`RevokedSession`); a password reset or any bump of
    `User.tokenVersion` signs the user out everywhere.
  - **CSRF:** `originCheck` (`middleware/security.ts`) refuses POST/PUT/PATCH/DELETE whose `Origin`
    (or `Referer`) isn't in `CORS_ORIGINS`, on top of `SameSite`. The client sends the cookie with
    `withCredentials` (`apiClient`); there is no CSRF token to plumb.
  - **Roles:** `User.role` is `user` or `admin`; `requireAdmin` guards `/api/system/status`. Make an admin
    with `npm run user:role -- <email> admin` (runs against `server/.env`'s database).
  - **Email flows** (password reset 1 h, email confirmation 24 h): tokens are random, single use, stored
    only as a SHA-256 hash (`AuthToken`, `services/authTokens.ts`); a new request cancels the previous
    link; `forgot-password` answers the same for unknown emails; `emailLimiter` allows 5 mail-sending
    requests per hour per IP/user. A reset also verifies the address. Confirmation is informational: it
    does not block use of the app.
  - **Mail** goes through `services/mailer` (`MAIL_DRIVER=log|file|resend`; `log`/`file` for
    development and tests, **Resend** in production, which refuses to start with anything else because
    the links are secrets). Tests capture mail with `setMailer`.
  - **Delete account** (`DELETE /api/auth/account`, needs the email typed again and the password if
    there is one) deletes the user (projects, scenes, jobs cascade) and then every stored file under
    `floor-plans/<user>/`, `glb/<project>/`, `project-files/<project>/` (`storage.deletePrefix`).
  - Passwords are bcrypt with 12 rounds; a wrong email takes as long as a wrong password and gets the
    same answer.
- **Dependencies:** CI runs `npm audit --omit=dev --audit-level=high` in client and server; fix findings
  with `npm audit fix` or an upgrade (the client pins `@grpc/grpc-js` via `overrides` until Firebase
  ships a fixed version).
- **Uploaded files are private** (`server/services/storage/`). `STORAGE_DRIVER=local|r2` picks the
  backend (`SIGNED_URL_TTL_S` the link lifetime). The database and saved scenes hold a stable
  *reference* (`/uploads/<key>`) that opens nothing; the API swaps it for a short-lived signed link
  when it answers (`signUrl` / `signUrlsDeep`) and turns links back into references when the client
  sends them (`unsignUrlsDeep` in `saveHome`). Rules: never put a signed link in the database; always
  go through `putObject`/`getObject`/`deleteObject`; when signing something a client can influence
  (the home document) pass an `allow` filter so a reference to someone else's file never becomes a
  link (`signHome` allows only `project-files/<projectId>/`). Keys carry a user or project prefix
  (`storage/keys.ts`). The furniture catalog is not an upload: it ships in `server/public` at `/static`.
- **Known gaps** (tracked, not yet fixed): React's escaping is still the rule — never
  `dangerouslySetInnerHTML` user content. A local account that is never email-confirmed can be linked
  to a Google sign-in for the same address (account pre-hijacking); fixing it means requiring
  confirmation before linking.
- Client-side keys (e.g. Firebase web config) are public by nature but still belong in env config, not
  scattered through code.

---

## 6. Testing

- **Every feature ships with tests.** At minimum: one happy path and one failure path per feature (see
  the Definition of Done in `04-feature-specification.md`).
- **Server** (Vitest, `server/vitest.config.mts`): two kinds of tests.
  - *Unit* — `*.test.ts` next to the code. No database, network or `.env`: config is fixed in the
    Vitest config, the database is mocked (`vi.mock('../config/db')`), `fetch` is stubbed for the AI
    service. `npm run test:unit` (also `test:watch`).
  - *Integration* — `server/tests/integration/`. The real app (`createApp()` from `app.ts`, no port)
    over HTTP with Supertest, against the **test database**: a separate Neon branch whose URL is
    `DATABASE_URL` in `server/.env.test` (gitignored) locally, or the `TEST_DATABASE_URL` secret in CI.
    Every test starts from empty tables (the furniture catalog is seeded once and kept). Uploads go to
    a temporary `UPLOAD_DIR`; the AI service and Firebase are mocked. The config **refuses to run if
    the test URL points at the same Neon endpoint as `server/.env`**, and skips integration tests when
    no test database is configured. `npm run test:integration`.
  - Cover each route's happy path, its validation (400), auth (401), ownership (someone else's id →
    404) and its conflicts (409) — see the existing files for the pattern and `helpers.ts` for
    `signUp`, `createProject`, `convertedProject`.
  - `npm test` runs both; `npm run test:coverage` adds coverage with floors (statements 95%,
    branches 84%, functions 96%, lines 96%) — raise them as coverage grows, never lower them to pass.
- **Python service** (`Ai-service/`, pytest): `uv run python scripts/check.py` runs what CI runs (ruff,
  format, mypy, `pytest --cov` with the floor in `pyproject.toml`, 94% lines + branches; raise it, never
  lower it). Cover request validation (422), the shared secret (401/503), refusals (`{"detail": ...}`),
  and check detector output against `contracts/detection-v1.schema.json` (`tests/test_contract.py`).
  The segmenter's code runs in CI on **randomly initialised weights** on the CPU
  (`tests/test_segmenter.py`); tests that need the trained `Model/best.pt` are skipped without it.
  - *Logging* (`app/logs.py`): one JSON object per line (`LOG_FORMAT=text` for a terminal), every line
    tagged with `requestId` (the `X-Request-Id` the server sends with each AI call, echoed back) and
    `jobId`. Facts in `extra`, never images, results, secrets or headers. Health probes aren't logged.
    The server logs the same id as `aiRequestId` ("AI call finished/failed").
  - *Detection quality* is measured, not eyeballed: `uv run python eval/evaluate.py --data
    D:/TrainXPLOR/data/processed/test` scores walls (P/R/F1 with 3 px tolerance, IoU,
    count error), doors and windows (centre-matching F1, count error), for `unet`, `opencv` and
    `oracle` (the vectorizer on the ground truth). It also runs every detection through the server's
    real import (`server/scripts/evalImport.ts`: bridge → home document → derived rooms, unit-tested
    so a server change can't silently break it) and scores what gets STORED against the plans'
    vector labels (`eval/truth.py`, from each plan's `meta.json`): wall runs (one straight line
    however many pieces) against the true count, centre-line P/R/F1, thickness error and spread
    along a line, openings kept / not fitting / width error, rooms matched and typed. Tune
    thresholds on the **val** split, report on **test**, so the yardstick isn't tuned to.
  - *Wall clean-up* (`app/services/wall_cleanup.py`): every rule that turns the traced skeleton into
    walls is one pure, tested function, applied in a fixed order by `clean_walls`; every threshold
    lives in `CleanupConfig` (in multiples of the plan's median wall thickness, or degrees), with a
    comment saying how its default was measured. Try other values without editing code:
    `eval/evaluate.py --cleanup chamfer_len=3,spur_len=2` (the run's manifest records them). A rule
    is kept only if it improves the import numbers on val without breaking a guard rail (wall F1 −0.005,
    door/window F1 −0.01, rooms closed: no drop); a rule that doesn't earn its place is deleted, not
    left switched off. After the graph clean-up, `app/services/wall_thickness.py` classes each wall
    exterior or interior (reported as `exterior` in detection-v1) and gives each wall line of one
    class one thickness. Detected doors and windows are fitted onto their wall line by the server's
    bridge (`services/converter/fitOpenings.ts`), since only the bridge knows where it splits walls;
    `normalizeCanvas` itself is unchanged because it also reads old saved projects.
  - The coverage floor is compared at two decimals (`precision = 2` in `pyproject.toml`): with whole
    numbers, 93.61% rounded up to a 94% floor and passed while pytest-cov printed "not reached".
    Results go to `eval/results/` (not committed); `eval/baseline.json`/`.md` is the committed
    reference every run is compared with. A change to detection or vectorization reports its
    before/after numbers; when it is accepted, `--save-baseline`. Same `plansSha256` = comparable runs;
    same `outputSha256` = identical detections.
- **Client** (Vitest + jsdom, `client/vitest.config.js`):
  - *Logic* — keep editor logic in pure modules (e.g. `editor/plan2d/plan2d.ts`,
    `editor/scene/wallPieces.ts`) next to a `*.test.ts`.
  - *Components* — `*.test.tsx` next to the component, with React Testing Library: find things the way a
    user does (`getByRole`, `getByLabelText`, visible text) and act with `userEvent`, not by reaching into
    state or class names. The API is faked with **MSW** (`src/test/server.ts`: `server.use(http.get(…))`
    per test; any request a test didn't fake fails it). Firebase is mocked with `vi.mock`.
  - Pages are rendered inside a `MemoryRouter` with stub routes, so navigation is asserted by what
    appears (e.g. "Dashboard").
  - The WebGL (3D) and Konva (2D) canvases don't run in jsdom: test their logic as pure functions and
    check the canvases by hand in the browser.
  - `npm test`, `npm run test:watch`, `npm run test:coverage` (floors: statements 95%, branches 85%,
    functions 95%, lines 96%; CI runs it).
- **End-to-end** (Playwright, `client/e2e/`, `client/playwright.config.ts`): the real client and API in
  a real browser, against the **test** database (same `server/.env.test` / `TEST_DATABASE_URL` and the
  same refusal to touch the main database). Playwright starts both servers on their own ports (API 5101,
  app 5273), so `npm run dev` can keep running. Locally it uses the installed Chrome.
  - Cover user *journeys* (sign up → draw → convert → furnish → save → reload), not details the unit
    and component tests already check. The canvases are driven with the mouse in screen space; check
    the outcome through the API (`fixtures.ts`: `api.canvas()`, `api.scene()`), not pixels. Set up
    starting states through the API too (`api.createProject`, `api.saveCanvas`, `api.convert`).
  - Users are `e2e-*@example.test` and are deleted after the run (with their projects).
  - `npm run e2e` (headless), `npm run e2e:headed` (watch it), `npm run e2e:report` (last report;
    failures keep a trace and screenshot).
  - **The 3D look is checked by pixels, on one fixed scene** (`e2e/realismScene.ts`: three rooms,
    doors, windows, catalog furniture, a light; with its camera presets). The e2e app is built with
    `VITE_E2E=1`, which mounts a test hook in the 3D canvas (`components/Editor/SceneProbe.tsx`,
    left out of other builds): `window.__xplor3d.setCamera(view)`, `whenReady()` (nothing loading,
    a few frames drawn), `stats()` (draw calls, triangles, textures of the last frame),
    `orbit(path)` / `walk(route)` (frame times), and for walk mode `setMode`, `walkKeys(codes, ms)`
    (held keys replayed in fixed 1/60 s steps, so positions are the same on any machine),
    `walker()`, `placeWalker(pose)`, `cameraPosition()`, `lens()`, and for the dollhouse
    `hiddenWalls()` and `screenPoint(p)` (a world point in page pixels, to click it). `e2e/look3d.spec.ts` compares each preset's canvas with a committed
    baseline (`look3d.spec.ts-snapshots/`, `-chrome-win32` only until e2e runs in CI) and keeps the
    scene under a draw-call and triangle ceiling. A change to the look updates the baselines on
    purpose (`npx playwright test look3d --update-snapshots`) and shows the new pictures for review.
    Headless Chrome drew identical pixels every time (same page, reload, new browser; GPU and
    SwiftShader, measured 2026-11-30), so the tolerance is small (0.2% of pixels).
  - **3D measurements** (`playwright.perf.config.ts`, `perf/`, not part of `npm run e2e`):
    `npm run perf:3d` measures the frame rate of the fixed scene on this machine's GPU (two camera
    orbits and an eye-level walk from the living room through a door into the bedroom, the walk
    again in walk mode and the overview orbit in the dollhouse, at High and Low; headed
    Chrome, vsync and the frame cap off, 1× and 1.5× pixel ratio; the numbers are relative, compare
    before / after on the same PC); `npm run perf:stability` re-checks that the picture is the same
    every time (run it twice; needed after any change that adds noise, e.g. AO); `npx playwright
    test -c playwright.perf.config.ts --project=walk-look` takes walk mode's shots from fixed spots
    with their brightness (High / Low; `WALK_LOOK_LABEL` names the run). Results go to
    `perf/results/` (not committed). Never run them at the same time as the server's integration
    tests or the e2e (one test database).
- **CI runs the full suite on every PR.** A feature is not "done" until its tests exist and pass.
- Don't claim something is tested if it isn't — say what's covered and what isn't.

---

## 7. Database & Migrations

- **Schema changes go through Prisma migrations** — never hand-edit the live database.
- **Never edit or delete a migration that has been merged/applied.** Fix forward with a new migration.
- Give migrations meaningful names (`add_scene_unique_constraint`, not `update1`).
- Review schema changes carefully in PRs — they are the hardest thing to reverse.
- **The migrations rebuild the schema from nothing.** Since 2026-11-12 the history starts at one
  baseline (`prisma/migrations/20261112000000_baseline`, the full schema as it was then); earlier
  migrations were folded into it because two of them had been applied but never committed.
  `npm run db:check-migrations` (server) proves the folder still builds exactly `schema.prisma`; CI
  runs it when `TEST_DATABASE_URL` is set.
- **Making a schema change:** edit `schema.prisma`, then create its migration against a disposable
  database — the Neon *test* branch or one of your own — never the main one:
  `DATABASE_URL=<test branch direct URL> npx prisma migrate dev --name add_x`. Commit the schema and
  the new migration folder together, and run `npm run db:check-migrations`.
- **Applying migrations** to a real database: `npm run db:deploy` (`prisma migrate deploy`), which
  only applies new migrations and never resets anything. Check with `npm run db:status`.
  **Never run `prisma migrate dev` or `migrate reset` against the main database** — they can drop it.
- **Use Neon's direct host (without `-pooler`) for anything migration-related.** Prisma changes
  connection settings while migrating (e.g. the schema it works in); through the pooler those
  settings stick to pooled connections that the app then reuses. The app itself keeps the pooled URL.

---

## 8. Dependencies

- **Commit lockfiles** (`package-lock.json`, `Ai-service/uv.lock`) — reproducible installs matter.
- **Python deps are managed with [uv](https://docs.astral.sh/uv/)**, not pip: `Ai-service/pyproject.toml`
  lists direct dependencies, `uv.lock` pins everything, `.python-version` pins the interpreter (3.12,
  matching the Docker image). Add a dependency with `uv add <pkg>` (updates both files); never
  hand-maintain a `requirements.txt`. CI and the Dockerfile install with `uv sync --frozen`, so a stale
  lockfile fails the build.
- **Add dependencies deliberately.** Prefer the standard library / existing tools; justify new deps in
  the PR. Remove unused ones.
- Keep dependency bumps in their own `chore(deps):` commits/PRs.

---

## 9. The Basics (don't skip these)

- **Never commit** `node_modules/`, `venv/`, `dist/`/build output, `.env`, or OS junk (`.DS_Store`).
  `.gitignore` covers these — don't force-add around it.
- **Pull/rebase before you push.** Resolve conflicts locally; never force-push shared branches.
- **Keep the working tree clean** — commit or stash before switching context.
- **Commit and push only your own change.** If you didn't intend to touch a file, don't include it.
- **Write commits and PRs for the next person** (which is often future-you): explain *why*, not just
  *what*.
- **Leave the tree better than you found it** — small, safe cleanups are welcome; large drive-by
  refactors belong in their own PR.

---

## 10. Local Environment & Cross-Platform Development

The stack must work the same on macOS, Windows and Linux (CI and containers are Linux).

- **Set up from scratch on each machine** — never copy `node_modules/` or `.venv/` between machines or
  OSes (they contain platform-specific binaries). Run `npm ci` in `client/` and `server/`, and `uv sync`
  in `Ai-service/`.
- **Secrets travel by hand, not git:** `server/.env`, `client/.env` and `Ai-service/.env` (whose
  `FASTAPI_SECRET` must match the server's)
  are gitignored; copy them securely or recreate them from the `.env.example` files.
- **Model weights travel by hand, not git:** get `best.pt` from the project lead and put it at
  `Ai-service/Model/best.pt` (`*.pt` is gitignored). Without it the AI service runs but reports 503.
- **PyTorch comes from the CUDA 12.6 build** (`pyproject.toml` pins the index): it supports Pascal
  (GTX 10xx) through RTX 40xx GPUs and falls back to CPU without an NVIDIA GPU. The first `uv sync`
  downloads ~2.5 GB.
- **Local uploads are machine-local:** `server/uploads/` (floor plans, GLBs) is not in git, so projects
  created on one machine show missing images/GLBs on another. With `STORAGE_DRIVER=r2` files live in
  the bucket (existing local files were not migrated: start fresh). The R2 bucket needs a CORS rule
  allowing GET from the frontend origin (textures and the trace image are fetched by the browser).
  The R2 contract test runs only when `R2_TEST_ENDPOINT_URL`, `R2_TEST_ACCESS_KEY_ID`,
  `R2_TEST_SECRET_ACCESS_KEY` and `R2_TEST_BUCKET_NAME` are set.
- **Run commands:** API `npm run dev` (port 5001), client `npm run dev`, AI service
  `uv run uvicorn app.main:app --port 8000`, or everything backend via `docker compose up --build`.
  Tests: `npm test` in `server/`, `uv run python scripts/check.py` in `Ai-service/`; `npm run check` in `client/` and
  `server/` for everything CI checks.
- **npm scripts must be shell-neutral.** npm runs scripts with `cmd.exe` on Windows, so POSIX shell syntax
  (`$(…)`, `find`, `rm -rf`, `VAR=x cmd`) breaks there. Prefer Node-native flags or cross-platform tools
  (e.g. run tests through `vitest`, never `rm -rf coverage && …`). Node ≥ 22 everywhere (CI and the
  server's Docker image use 22).
- **Casing and line endings:** keep import casing exact (see §4); let git normalize line endings rather
  than committing CRLF churn.
- **Docker on Windows** uses Docker Desktop (WSL 2 backend). Compose must be ≥ 2.17 for the server's
  `additional_contexts` (see `03` §3).

---

## 11. Where Things Live

- **Foundational docs** (`docs/01`–`05`) describe the intended product, architecture, deployment,
  features, and process. They are **timeless** — no build status inside them.
- **Status reports** (`docs/status-reports/`) capture point-in-time reality: what's built, what's
  broken, what's next. **All progress tracking goes here.**
- When behavior or architecture *changes*, update the relevant foundational doc **in the same PR**.
  When you want to record *progress*, add or update a status report instead.
- **Editor code is layered; keep page files thin.** A page wires pieces together and holds little logic:
  - *pure logic* (no React): `client/src/editor/` — e.g. `editor/plan2d/plan2d.ts` (2D tools in
    metres), `editor/scene/*`, each with a `*.test.ts`; document rules and commands in `@xplor/home`;
  - *state and behaviour* (hooks, one concern each): `client/src/pages/home/` — the document and its
    undo history (`useHomeDocument`), loading, autosave and the view a project opens in
    (`useProjectHome`), and what both views share: adding furniture and suggestions
    (`useAddFurniture`), the suggestions list (`useSuggestions`), restyle, the assistant's chat
    (`useAssistant`, held by the page) — then
    `client/src/pages/editor2d/` — selection, viewport, pointer tools, shortcuts, export — and
    `client/src/pages/editor3d/` — the scene objects, placing things, keyboard, exports;
  - *rendering*: `client/src/components/Editor2D/` — top bar, tool palette, properties sidebar, and
    the Konva stage with one file per kind of shape (`shapes/`); `client/src/components/Editor/` for 3D.
  - The 3D canvas (`components/Editor/EditorCanvas.tsx`) is thin: grid geometry (`editor/scene/grid.ts`)
    and screen-to-scene picking (`pick.ts`) are pure modules in `editor/scene/`, each with a test;
    room bounds and collisions are document rules in `@xplor/home`, not 3D code.
  - The dashboard follows the same split: hooks in `pages/dashboard/` (`useProjects`,
    `useProjectActions`, `importResult.ts`, `dxfLayers.ts`), rendering in `components/dashboard/`
    (project grid and the dialogs). End-to-end tests that need floor-plan detection use the fake AI
    service `client/e2e/fakeAiService.mjs` (started by `playwright.config.ts`).
  - **Import Floor Plan takes an image or a CAD drawing.** A `.dxf` goes through two steps in
    `useProjectActions`: create the project and read the file (`import-dxf` without a mapping), then
    `CadLayerModal` lets the user say what each layer holds and the units (pre-filled with the
    server's guesses; the plan's size in metres is shown so wrong units are obvious), and the import
    runs with that mapping. Cancelling at the layer step deletes the empty project. The editor's
    `ImportBanner` then says how many walls came in and repeats the import's notes. The e2e journey
    uses `client/e2e/two-room-flat.dxf`, written by the server's `toDxf(twoRoomFlat())`.
  - Slow work runs as a **job**, not inside a request: the endpoint stores its input, creates a `Job`
    and answers 202; `server/services/jobs/` (`queue.ts` claim/retry/lease, one `*Job.ts` handler per
    job type, `worker.ts`) runs it; the client polls `GET /api/jobs/:id` (`pages/dashboard/pollJob.ts`).
    Handlers throw `PermanentJobError` for outcomes retrying cannot change; any other error is retried.
    Integration tests run the worker by calling `processNextJob()`; the worker itself is started only
    from `server.ts`.
  - **One home document (F9, in progress).** A project becomes one `home-v1` document
    (`contracts/home-v1.schema.json`, metres, levels → walls, openings anchored to walls, labels,
    items, lights); the 2D plan and the 3D scene are two views of it. Its logic is the shared package
    **`@xplor/home`** (`shared/home/`, design in `docs/plans/f9-home-document-design.md`): types,
    `describeHome` (rooms, the room each item stands in, editing area, conflicts: all DERIVED, never
    stored), `homeToSceneV1` (the 3D structure), the commands with `applyHomeCommand` and the
    undo history, `legacyToHome` (migration), and walking at eye height (`walk.ts`, P3: what blocks
    a walker, `moveWalker` collide-and-slide, `walkStart`, `roomAt`; the open door leaf's place is
    one rule, `doors.ts`, shared with the 3D door fixture). Rules: ids unique across the home; an opening sits
    on a wall of its level and fits on it, and goes when the wall goes; items stay in the editing area;
    no command may create a NEW conflict (item in a wall, items overlapping, opening not fitting), and
    a wall change may not leave furniture that stood in a room outside every room. Existing conflicts
    never block. `@xplor/home` is pure TypeScript consumed as source by client and server (linked as
    `file:../shared/home`): no I/O, no clocks, no randomness (ESLint enforces `Math.random`/`Date.now`),
    callers pass ids. It has its own `npm run check` (coverage floors in its `vitest.config.mts`).
    Install it before the client or server (`cd shared/home && npm install`): its dependencies
    resolve from its own `node_modules`. Vite dedupes `zod` so the bundle carries one copy.
    Server side (`services/home.ts`): `Project.document` (+ `documentVersion`, `lastView`);
    `GET /api/projects/:id/document` returns the stored document or, while there is none, one
    derived from the canvas + active Scene (`derived: true`, with `notes`); `PUT` takes
    `{ document, version }` (409 `DOCUMENT_CONFLICT` when stale, 422 `INVALID_DOCUMENT` for rule
    breaks such as duplicate ids); `PUT /:id/view` remembers 2D/3D. File links are signed on read and
    unsigned on save. **The document is the only thing written** (since H5): the old canvas save,
    `/convert` and `/scene` endpoints are gone, and the floor-plan import job writes the document
    (detection → canvas-v2 bridge → `legacyToHome`). `Project.canvas` and the `Scene` table are
    read-only, kept to derive the document of a project saved before F9.
    `npm run home:migrate -- --db=test|main [--apply]` (dry run by default) stores those derived
    documents; on main only with the owner's yes.
  - **The 2D editor is a view of the home document** (H3). `pages/home/useHomeDocument` holds the
    document and its history: `dispatch(cmd)` = one undo step (or a rejection with a reason and no
    step), `preview(cmd)` = a gesture in progress (returns its result; a rejected preview keeps
    showing the last allowed one, so a dragged sofa stops at the wall; tools dispatch that last
    allowed command when the gesture ends). Pure tool logic in metres lives in `editor/plan2d/`
    (snapping, drawing, box select, duplicate). The stage draws in board pixels: `planView.ts` maps
    metres ↔ board px through the document's `trace` (px per metre + offset), so the uploaded plan
    lies 1:1 under the drawing and calibrating (`rescalePlan`) never moves it on screen. Points that
    become part of the document must be plain `{ x, y }`: the schemas are strict and refuse extra
    keys. Furniture shows as its footprint (`itemSolid`), red when in a conflict. Never change the
    document any other way: add a command in `@xplor/home` (with a test in its `apply.test.ts`).
  - **Adding furniture is the same in both views** (P3.0). The 2D view has the furniture library
    under its tools (`components/Editor2D/FurniturePanel`, reusing `AssetList` with `onPick`): a
    click adds the piece in the middle of the view, a drag where it is dropped (`planView.ts`
    `stageToBoard` → metres). Both views go through `pages/home/useAddFurniture` (catalog size, or
    the model measured when the catalog has none; one `addItems` command; the new piece selected)
    and the pure `editor/placing/placing.ts` (`addItemNear`, `freeSpotNear`, `towardRooms`, new
    items and lights). Each piece's box is its own size, so the rules keep pieces of any size
    apart. When the plan has rooms, **new furniture lands inside one**: the search starts at the
    asked-for point if it is in a room, else in the middle of the nearest room, and accepts only
    spots in a room (the rules flag a piece outside every room but don't refuse it; a click on
    empty board must not drop the piece there). No free spot within 4 m: nothing is added and
    the user is told.
  - **Furniture catalog** (P5). `server/scripts/furniture-catalog.json` (Zod-checked in
    `services/catalogSeed.ts`, seeded with `npm run seed:assets`) gives every item a **credit**
    (author, licence as an SPDX id, https source page, optional title) and **styles**
    (`simple` = the Kenney kit, `modern`, `scandinavian`, `classic`), as file defaults or per
    item; both go into `Asset.metadata` and the `/api/assets` items. Licences allowed: `LICENSES` in
    `services/catalog.ts` (CC0 and CC-BY only: nothing that forbids commercial use or
    redistribution); a catalog with an uncredited item is refused. CC-BY models are credited on
    the public `/credits` page (`GET /api/assets/credits`, linked from the footer). Models load
    through `editor/scene/modelLoader.ts`: Draco (decoder in `client/public/draco/`), meshopt and
    KTX2 textures (Basis transcoder in `client/public/basis/`; both copies of three's own, kept
    byte-equal by tests). `npm run catalog:report` (server) reports role coverage and each
    model's size / triangles / textures.
  - **Asset pipeline** (P5.2). Realistic models are built, never hand-edited: list each one in
    `server/scripts/catalog-sources.json` (Poly Haven id, or a file plus its credit; name, room
    types, tags, styles; `hero` for sofas / beds; `fix.scale` / `fix.rotateY` only when the
    model needs it) and run `npm run catalog:build` (server; `-- --only <slug>`,
    `--no-thumbnails`). It downloads (cached, md5-checked), normalises with glTF-Transform
    (metres, front toward +z, origin at the base centre, node transforms baked; animations dropped,
    specular / glossiness materials converted to metal / roughness), joins meshes
    by material, measures the size, simplifies only over the triangle budget, encodes textures
    to KTX2 with `ktx2-encoder` (Basis as WASM, no external tool; colour 1024 px ETC1S, normal
    maps 512 px UASTC, roughness / metalness / AO 512 px ETC1S: `TEXTURE_SIZE`) and compresses
    geometry with Draco. Then the client's `npm run catalog:thumbnails` (Playwright, dev-only
    page `catalog-thumbnail.html`) loads each GLB through the editor's own loader in Chrome,
    checks it (geometry decoded, every texture GPU-compressed, size and origin as measured, no
    page errors) and saves a 256 px WebP from one fixed camera (`editor/catalog/thumbnailView.ts`).
    Output in `server/catalog-work/out/` (not committed): models, previews, `catalog.json` (the
    catalog file's shape, Zod-checked) and `report.md` against the budget
    (`scripts/pipeline/budget.ts`: ≤ 1 MB per file, median ≤ 512 kB, ≤ 20k triangles or 50k
    for a hero, ≤ 1024 px textures, ≤ 3 materials). The size is also compared with the one
    Poly Haven states; a footprint turned 90° from it is reported until the item has a
    `fix.rotateY`. The command exits 1 on any failure or excess.
    **Sources (P5.3):** Poly Haven (CC0) and Sketchfab (`from: { sketchfab: <uid> }`, CC0 or
    CC-BY only, checked from the API's licence). Sketchfab is a source, never a dependency
    (the user's rule): a model is downloaded once with `SKETCHFAB_API_TOKEN` (server/.env, only
    the pipeline reads it) and kept with its credit and sha256 in
    `catalog-work/sources/sketchfab/<uid>/`; builds never call Sketchfab again, and the app
    serves only the built files. Builds are kept per item (keyed on its sources entry, `model.ts`
    and the budget numbers it applies): only new or changed items are rebuilt (`--force` for all).
    **Publishing (P5.6):** `npm run catalog:publish` (server; `-- --dry` to only count) uploads the
    built models and thumbnails to the **public** catalog bucket on R2 (`CATALOG_R2_BUCKET`, never
    the private uploads bucket in `R2_BUCKET_NAME`) under content-hashed names
    (`catalog/models/<slug>-<sha256:12>.glb`, cached as immutable for a year), skips files already
    there, never deletes (saved projects keep their links), checks every file over
    `CATALOG_PUBLIC_URL`, then writes `server/scripts/furniture-catalog-xplor.json` (committed;
    source `xplor`, `baseUrl` = the public folder). `seed:assets` and the test setups seed both
    catalog files (`CATALOG_FILES`; a catalog with a `baseUrl` links its files there, else
    `/static/furniture`). The bucket needs a CORS rule allowing GET from the frontend's origin
    (the editor fetches the GLBs), so integration tests and e2e need the internet for the
    realistic items. Kenney stays in the repo as the offline fallback.
    Hand fixes: `fix.rotateY`, `fix.scale`, or `fix.height` / `fix.width` (scale uniformly until
    that side is so many metres: Sketchfab files come in cm, inches, mm or normalised to 2 m);
    `hero` (sofa, bed, bath, shower: 50k triangles, 6 materials); `textureSize`;
    `ignoreStatedSize`. A model whose largest side isn't 5 cm to 3.5 m stays out of
    `catalog.json` until fixed. Styles: `simple` (Kenney), `modern`, `scandinavian`, `classic`.
  - **Project style** (P5.4). One list, `@xplor/home` `STYLES` (the server's catalog imports
    it). A home may carry an optional `style` (home-v1), changed only with the `setStyle`
    command (one undo step, autosaved). It is picked in "Project style" above the furniture
    library in both views (`components/Editor/StylePicker`). The library (`AssetList`) starts
    filtered to it (All without one), shows how many matches the filter hides, and "Show all"
    is one click; an item without styles counts as `simple`. Suggestions rank each role's items
    by `styleRank` (`services/recommender/ruleBased.ts`): the home's style, then `simple`, then
    other styles. **Default style** (P5.6, the user's choice): `@xplor/home` `DEFAULT_STYLE` =
    `modern`. A new project is stored with it (`withDefaultStyle`: empty project, image import,
    DXF import), and a home without a style gets suggestions ranked as if it had it (its
    document is left as it is). In 3D a style is a **material set**: its own wall paint
    and wood floor (`@xplor/home` `surfaceSet`, scene-v1 material ids such as
    `floor-wood-classic`; tiles and the outside render are shared); no style and `simple` keep
    the default set. Surface textures load only for surfaces in use
    (`editor/scene/surfaceLibrary.ts`), so a project downloads its own style's floor only. Style
    floors are encoded with `npm run textures:encode` (server, `scripts/encodeSurfaces.ts`,
    credits in `client/public/textures/LICENSES.md`).
  - **Restyle** (P5.5). "Restyle furniture" under the project style in both views
    (`components/Editor/RestylePanel`, hook `pages/home/useRestyle`): one room or the whole
    project, to one style. The server plans it (`POST /api/projects/:id/restyle`,
    `services/restyle.ts` `planRestyle`, pure): each catalog piece (by `catalogId`, else by its
    model file) gets its recommender role; its new version is that style's piece for the role
    closest in width + depth (the room type's first). It takes the old spot, turn and id;
    back-to-wall roles keep the back edge, the rest the centre; what stood on it follows its new
    top. Each swap must pass `applyHomeCommand`, stay where it was put and stay in its room,
    else the next candidate; none fits = the piece stays and is reported ("no room"), the style
    has none = "no match". The answer is ONE batch command (one undo step; the whole project
    also gets `setStyle`), the swapped and kept lists and a count already in the style; the
    client re-checks the command on apply. Imported models and shapes are never touched.
  - **Suggestions quality** is measured, not eyeballed (P6.0). `uv run python
    eval/export_rooms.py --data D:/TrainXPLOR/data/processed/test` (Ai-service) exports each
    labelled plan's oracle detection, named rooms and door widths (`eval/results/`, not
    committed: the dataset's plans); `npm run eval:suggestions -- <rooms.json>` (server,
    `scripts/evalSuggestions.ts`, pure parts in `evalSuggestionsFacts.ts`) imports each plan
    through the real import at a scale set by its median door (0.9 m), names its rooms with
    labels (largest room first), adds every suggestion one `addItems` command at a time as the
    editor does, and measures the result with `services/recommender/layoutMetrics.ts`:
    essentials per room type, refused adds and conflicts, doors and windows blocked, clearances
    per role (in front, beside a bed, behind a chair; partner pieces allowed), doors a walker
    can no longer pass through and pieces cut off from the home's main walkable floor (the
    `@xplor/home` walker on a 0.1 m grid), and sofa ↔ TV facing. The summary is compared with
    the committed `scripts/suggestions-baseline.json` (`--save-baseline` once a change is
    accepted). Every recommender is measured with the same yardstick, adding its single pieces
    one by one and (P6.2) its groups one `addItems` each. Since P6.4 it also counts the
    pieces in the home's style and in another style (neither it nor the simple kit).
  - **Recommenders** (P6.1). `RECOMMENDER` picks one (`services/recommender/index.ts`); both
    use the kits and roles of `rules.ts` through `rulesRecommender(name, placer)`
    (`ruleBased.ts`). `rules-v2` is the default since P6.4 (it beat v1 on the eval);
    `RECOMMENDER=rules-v1` brings v1 back for comparison. `rules-v1` (`firstFitPlacer`)
    takes the first spot that fits. `rules-v2` (`scoredPlacement.ts`) scores every candidate spot: a window
    hidden (counting what will stand on the piece), its own free floor missing (`NEEDS`, v2's
    own rules: kept separate from the yardstick on purpose), another piece's free floor
    covered, a TV stand not facing the sofa (each a broken rule), little floor in front of a
    sofa (a preference); then takes the best spot that a walk grid (walker radius, 0.1 m)
    says keeps the room's doors on its main floor and every piece reachable, and that leaves
    a spot for each must-have still to come. Kit entries marked `mustHave` (the room's
    essentials) take the least bad spot when no spot is clean; other pieces are left out.
    Deterministic: candidates come in a fixed order and ties keep it. A light that would
    hang into head height (a long pendant) may hang centred over a dining table, coffee table
    or bed instead, where nobody walks (P6.4); its own free floor is then not taken. The
    lookahead lists each later must-have's spots once per placement and only re-checks in
    full when the new piece covers all of them (P6.4: same answers, a 23 s kitchen now 3 s).
  - **Suggestions run on their own thread** (P6.4). rules-v2 takes ~0.6 s for a typical home
    (p95 ~2 s, a 19 × 11 m open plan ~6 s): on the API's thread every other request would
    wait. `services/recommender/thread.ts` `recommendOffThread(name, input)` sends the ask to
    one long-lived worker (`worker.ts`, started on the first ask with `--import tsx`, unref'd),
    which answers asks in turn through `registry.ts` `answer` (the registry has no config, so
    the worker never loads `env`). An ask past 30 s, or a worker that dies, gets a 503
    `SUGGESTIONS_UNAVAILABLE`; the next ask starts a new worker. Code that needs a recommender
    directly (the eval, tests) calls it as before.
  - **Groups** (P6.2). Each room's answer carries `groups` (best first, not cut by `limit`)
    above its single `suggestions`. A group (`rules.ts` `GROUPS`: bedroom set, living set,
    kitchen fittings + dining corner, dining set, bathroom fittings, workspace, entry set) is
    every piece of its roles, as many as the room wants of each (a lamp on each nightstand, the
    dining chairs for the table), placed by the same placer in kit order in a space of its own
    (the room's groups share it; the singles keep theirs). Pieces of a repeated role take the
    first one's item when it fits (matching nightstands). Only the first piece of a must-have
    role is a must-have. A group is offered with at least two pieces and none of its
    must-haves left out; what the room already has is not repeated and anchors the rest.
    It is meant to be added as ONE `addItems` command (one undo step); the eval measures that
    too (`… groups` rows).
  - **Walls inside a room** (P6.3). The placers keep pieces `wallMargin` off the room's
    outline, which doesn't show a wall sticking into the room (a half wall, a stub the
    outline runs across). Such walls (`reachesInto`) are obstacles too, as the solid pieces
    the home's own rule gives (`wallBoxes` over `wallSolids`: around doors, below a sill,
    above a head), so the home never refuses a suggestion as "inside a wall".
  - **The panel** (P6.3). `components/Editor/SuggestionsPanel` is in both views: the right
    column in 3D, the top of the right sidebar in 2D (not while measuring or calibrating).
    Per room, its groups come first as cards ("Add all"), then the single pieces. Both views
    add through `useAddFurniture().addSuggestions(pieces)`: every piece on the spot the
    recommender picked, in ONE `addItems` command (one undo step; the rules take all or
    none), and the first piece is selected. While a new answer loads, nothing can be added
    (the spots may be stale).
  - **AI editor (P8)** (`server/services/assistant/`; plan and decisions in
    `docs/plans/continue-p8.md`). **The model never edits the home**: it answers with one small
    **intent** (`intent.ts`, `intent-v2`: `add`, `move`, `rotate`, `delete`, `recolor`, `restyle`,
    `renameRoom`, `suggest`, or `none` with a reason; `add` with `what: other` + `otherWhat` for
    furniture not in the library, refused by name), one flat JSON object. `checkIntent` parses it
    (Zod), checks what each action needs and refuses ids the home doesn't have. `askForIntent` asks
    once more, saying what was wrong, when an answer can't be used. The model sees a short text
    summary of the home (`summary.ts`: rooms, their furniture, windows and doors under short ids
    `r1` / `i1` / `o1`, the style and the selection), never the document; `refs` maps the short
    ids back. It never gives coordinates: `add` names a recommender role (`what`, one of
    `rules.ts` `ROLES`), and placement is the server's.
    - **Resolve (P8.1, `resolve.ts` `resolveIntent`)**: deterministic, model-free. Short ids back
      to document ids; new and moved pieces placed by the recommender's scored placer in one room
      (`ruleBased.ts` `roomForPlacing` + `placeScored`, with the `PlaceRequest.prefer` cost for
      "near" / "facing" a target); every change ONE command that `applyHomeCommand` has accepted
      (one undo step). Answer: `change` (command + reply + piece to select), `suggest` (a room id)
      or `refuse` (a reason code + sentence). The model's reply is shown only for a change made as
      asked, a suggestion or `none`; when the server refuses or adjusts (no space where asked =
      best spot in the room and says so; a turn nudged clear of a wall; what stood on a deleted
      piece) the server writes the sentence. What stands on a piece moves, turns or goes with it
      (`restyle.ts` `restingOn`). Only pieces that stand ON something (a lamp, a TV, a microwave)
      need it in the room; a coffee table with no sofa goes in the middle, a chair with no table
      by a wall. "Clockwise seen from above" is a negative `rotation.y` (the plan draws y down).
      `resolve.test.ts` resolves every expected intent of the eval cases.
    - **The model** is any OpenAI-compatible chat-completions server (`provider.ts`
      `openAiCompatible`: Gemini's compatible endpoint, Ollama, llama.cpp, vLLM...), chosen by
      `LLM_BASE_URL` + `LLM_MODEL` (+ `LLM_API_KEY`) in the server's env: off unless both are
      set, and nothing goes to a model they (or the fallback's settings) don't name. JSON is asked for with
      `LLM_RESPONSE_FORMAT` (a JSON Schema by default); the answer is checked anyway. Errors are
      `LlmUnavailableError` (unreachable, timeout `LLM_TIMEOUT_MS`, an error status) and
      `LlmRateLimitedError` (429). Gemini's free API is for development and demos only.
    - **The API (P8.2)**: `POST /api/projects/:id/assistant` `{ home, message (1–500 chars),
      selectedItemId?, selectedRoomId? }` (`controllers/assistantController.ts`,
      `services/assistant/answer.ts` `answerRequest`) answers 200 with the resolution (`change` /
      `suggest` / `refuse`; `refuse` with `reason: 'unclear'` when even the repaired answer was
      unusable). Nothing is stored: the editor previews, then applies the command and autosaves.
      `LLM_TIMEOUT_MS` is the budget of the whole request (the repair gets what is left, and is
      skipped under 1 s). No model configured: 503 `ASSISTANT_OFF`; the model unreachable, too
      slow or rate-limited: the **fallback model** (P8.2b, `LLM_FALLBACK_MODEL`, same address
      and key unless `LLM_FALLBACK_BASE_URL` / `LLM_FALLBACK_API_KEY`; `index.ts` `askModels`)
      is asked once with what is left of the budget (with a fallback the main model gets 60% of
      it, so one that hangs still leaves time), the repair on the same model; never for an
      unusable answer. Then, as the last resort, the **local model** (P8.4, `LLM_LOCAL_*`, off
      unless set; e.g. Ollama on the GPU PC): the hosted models share `LLM_TIMEOUT_MS` less
      `LLM_LOCAL_RESERVE_MS`, the local model has until the end (`modelDeadlines`); the main
      model is always asked, a later one only with 1 s or more left. `LLM_LOCAL_KEEP_ALIVE=-1`
      keeps it loaded in Ollama and `server.ts` warms it at start and every 15 minutes (a cold
      load takes over a minute); `LLM_LOCAL_REASONING_EFFORT=none` answers without thinking.
      Measure it with `npm run eval:assistant -- --local`. None answered: 503
      `ASSISTANT_UNAVAILABLE` ("not available right now"), no retry. Quota: `assistantLimiter`, `ASSISTANT_LIMIT_PER_HOUR` answered
      requests per user (failed ones don't count; real numbers in P7). Logs carry the provider,
      action, attempts, the model that answered (`fallback: true` + a warning for each model
      passed over and why), times and outcome, never the user's words. Tests swap the models with
      `replaceAssistantModels` (`tests/integration/assistant.test.ts`).
    - **Measure every change** of model, prompt (`prompt.ts`, `PROMPT_VERSION`) or intent shape
      with `npm run eval:assistant` (server; `-- --model <name>` for another model at the same
      address, `--delay-ms` for free tiers, `--save-baseline`): ~50 requests on two hand-built
      homes (`scripts/assistant-cases.json`, `scripts/assistantEvalHomes.ts`) with the intent
      expected; it reports accuracy, invalid answers before and after the repair, errors and
      latency against `scripts/assistant-baseline.json` (one entry per model).
    - **The panel (P8.3)**: "Assistant" at the top of the right sidebar in both views
      (`components/Editor/AssistantPanel`), above Suggestions. Its state is `pages/home/useAssistant`,
      held by `EditorPage` (not a view), so the conversation and a pending change survive the 2D /
      3D switch; the view adds its selection (`selectedItemId`) and where a `suggest` answer goes
      (the Suggestions panel's room) when it sends, and how to select the changed piece on Apply.
      A `change` is shown with `editor.preview(command)` (never an undo step) until **Apply** (one
      `dispatch`, one undo step, autosaved) or **Discard**; a new request discards it. Another
      edit or gesture ends the preview; "Show" brings it back, and a change that no longer fits
      says why and offers no Apply. The conversation is kept for the visit only, never stored.
      e2e runs the server against a fake OpenAI-compatible model (`client/e2e/fakeLlm.mjs`, its
      answer picked from the user's words; "busy" = 503).
  - **One editor page, two views** (H4). `/editor/:projectId` (`pages/EditorPage.tsx`) loads the
    document once (`useHomeDocument` + `useProjectHome`) and shows `pages/Editor2D` or
    `pages/Editor3D` with a 2D / 3D switch in the top bar (`components/Editor/ViewToggle`): one
    document, one undo history, so an edit in either view shows in the other and Ctrl+Z works from
    both. The project opens in the view it was left in (`PUT /:id/view`). `/editor/2d/:id` and
    `/editor/3d/:id` redirect there. The 3D view never holds state of its own: `editor/home3d/
    homeScene.ts` (`HomeScene`) reconciles three.js objects FROM the document (walls and floors
    rebuilt from `homeToSceneV1` when the plan changes; one wrapper per item or light, kept by id;
    models load asynchronously into their wrapper, a failed one shows as a red box of its size).
    The reconcile runs inside the canvas (`EditorCanvas`), so an object and the handles on it change
    in the same render. The handles move the live object as a preview (`transformCommand` in
    `editor/home3d/placement.ts` → `preview`); a refused move puts it back (`HomeScene.sync`), and
    letting go dispatches the last allowed command. Toolbar, library drops, suggestions, imports,
    the properties panel and the keyboard each dispatch commands; new furniture goes to the free
    spot nearest where it was asked for, inside a room (`addItemNear`, shared with the 2D view;
    see "Adding furniture" above). World coordinates are the plan's: plan
    (x, y) = world (x, z), no recentring.
  - **The 3D look (P2).** Light is set in `components/Editor/SceneLighting.tsx` from pure values in
    `editor/scene/lighting.ts` (tested): three's procedural `RoomEnvironment` as the environment
    light (no files; its strength is the document's ambient intensity × `ENVIRONMENT_PER_AMBIENT`,
    so the default 0.6 gives 0.4; the ambient colour is no longer used), one sun from scene-v1's
    `SUN` direction whose soft PCF shadow is fitted to the editing area (`sunRig`), and at High
    quality ambient occlusion (`@react-three/postprocessing` `N8AO`) followed by ACES tone mapping
    (tone mapping must be the composer's last effect: three only tone-maps when drawing to the
    screen). Walls and floors cast and receive shadows. **Render quality** High / Low
    (`QUALITY`): Low drops AO and placed lights' shadows, halves the sun's shadow map and keeps the
    pixel ratio at 1. It is a per-browser setting (`pages/editor3d/useRenderQuality`, localStorage
    `xplor.renderQuality`), never stored in the project; the toggle sits over the canvas
    (`QualityToggle`). Canvas `shadows="percentage"`: three r184 deprecates PCFSoftShadowMap, and its
    PCF is soft through `shadow.radius`. **Shadow maps are redrawn only when the scene changes**
    (`gl.shadowMap.autoUpdate = false`; `EditorCanvas` sets `needsUpdate` when
    `HomeScene.version()` moves: any update, a model or texture arriving, shadows switched). Anything
    new that changes what casts a shadow must bump that version. **Frames are drawn on demand**
    (Canvas `frameloop="demand"`, P2.5): an idle view draws nothing (e2e checks 0 frames in an idle
    second). R3F redraws on prop changes, drei's orbit controls and handles ask for their own frames,
    and `EditorCanvas` subscribes to `HomeScene.onChange` (every change, a model or a texture
    arriving included). Anything new that moves on its own (an animation, a fade) must call
    `invalidate()` each frame while it runs, or it will freeze.
  - **View modes (P3).** Over the canvas, Edit / Walk / Dollhouse (`SceneModeToggle`; not stored,
    a project always opens in Edit). The 3D navbar's "Walk through" button (P3.5, was "VR
    Preview") enters walk mode the same way. Walk mode's state is `editor/walk/walkSession.ts` (pure: held keys by
    `KeyboardEvent.code`, so WASD works on any layout; mouse look; `step(seconds)` moves with
    `@xplor/home` `moveWalker`, a frame counts at most 0.1 s); `components/Editor/WalkControls.tsx`
    feeds it keys, pointer-lock mouse moves (drag to look where pointer lock is refused) and frame
    times, draws frames only while a move key is held or the view turns, and puts the orbit camera
    back on leaving. In walk mode `EditorCanvas` turns off orbiting, picking, the handles and the
    grid, and the page hides the toolbar and side panels (view-only; undo / redo still work, the
    other 3D shortcuts are off). The walk starts at `walkStart` each time; the room label is
    `roomAt` on the derived rooms. The canvas box needs `min-w-0`, or it keeps its walk-mode width
    when the side panels come back. Walk mode's look (P3.3): its own lens (`WALK_LENS`: fov 60°,
    near plane 0.05 m, set and put back by `WalkControls`), and the ceilings cast the sun's shadow
    (`HomeScene.setCeilingShadows`, on only while walking, kept across a rebuild), so sunlight
    enters through the windows only; Edit keeps the roofless daylight.
    **Dollhouse (P3.4):** an orbit from above (the orbit controls' `maxPolarAngle` 65°, so the
    camera stays at least 25° over the horizon) with the ceilings hidden and the outside walls
    facing the camera hidden with their doors and windows. The rule is `editor/scene/cutaway.ts`
    (pure, tested): each wall's outward direction from its outside face (walls inside the home
    never hide; a plan with no outside faces uses "away from the middle of the walls"), the
    camera's viewing direction quantised to 8 sectors of 45°, a wall hidden when its outside turns
    toward the sector by more than `FACING_MIN` (cos 0.3). `EditorCanvas` feeds the sector each
    drawn frame to `HomeScene.setDollhouse(on, sector)`, which changes visibility (and
    `version()`, so the shadow maps are redrawn) only when the hidden set changes and keeps it
    across a rebuild. Editing is as in Edit; picking skips hidden objects, so a click goes through
    a cut wall to the room. Exports set each object visible (three's exporter skips hidden ones),
    so a GLB made in the dollhouse still holds every wall. Hidden walls cast no shadow either (the
    user's choice, 2026-11-30).
  - **Surfaces (P2.3).** `@xplor/home` derives each floor's and wall face's material id
    (`surfaces.ts`: tiles in kitchens and bathrooms, wood elsewhere; the outside face of a wall on
    the home's outer boundary, found by probing both sides of the wall for rooms) and puts it in
    scene-v1. The client maps ids to texture sets (`editor/scene/surfaces.ts` `SURFACES`: set,
    tint, real tile size) and `editor/scene/surfaceLibrary.ts` keeps ONE shared material per
    surface (marked `userData.shared`, so rebuilding walls never disposes it) and loads its KTX2
    textures once a renderer exists (`HomeScene.attachRenderer`). UVs are in metres
    (`metreUvs`), so textures keep their real size; each wall's pieces are merged into one mesh
    with at most two material groups (inside, outside: `outsideFaceParts`, `mergeWallParts`): one
    or two draw calls per wall in every pass. Textures live in `client/public/textures/` (CC0,
    `LICENSES.md`), encoded by `client/scripts/encode-textures.mjs` (KTX-Software; colour and
    roughness ETC1S, normals UASTC RGB, never `--normal-mode`: three reads RGB normals). three's
    Basis transcoder is copied to `client/public/basis/` and a test keeps it byte-equal to
    `node_modules/three` (re-copy it after a three upgrade).
  - **Doors, windows and ceilings (P2.4)** are built by the 3D view from scene-v1, no model files:
    `editor/scene/fixtures.ts` (pure, tested) gives each opening's parts as boxes in its wall's
    frame (window: frame, pane, a middle post when wider than 1.3 m; door: casing, the leaf open
    at 90° hinged on the wall's start side and standing out on its right, as the 2D plan draws
    it, two handles). `buildFromSceneV1` merges each wall's parts by part (frame, glass, leaf,
    handle: at most four draw calls per wall with openings; one decor object per wall,
    `fixturesId(wallId)`, so the dollhouse hides them with their wall) and all ceilings into one mesh at the
    tallest wall's height, facing down (invisible from above). They are `decor` scene objects:
    exported, never picked (`EditorCanvas` filters them). Their plain materials are `FIXTURES` in
    `editor/scene/surfaces.ts`: glass is an opaque, softly glowing daylight pane (real
    transparency would show the editor's dark background); ceilings and white paint glow faintly
    to stand in for bounced light, which the renderer doesn't compute. Glass and ceilings cast no
    shadow (the sun still reaches the floor from above, so the view from above keeps daylight).
  - Cross-cutting server services: `services/errorTracking/` (Sentry, `reportError`),
    `services/rateLimitStore.ts` (memory or Redis counts for the limiters in `middleware/security.ts`),
    `services/audit.ts` (security events into `AuditLog`). `server/instrument.ts` is imported first by
    `server.ts`. On the client, `services/errorReporting/` (lazy Sentry SDK in `sdk.ts`).
  - Optional external services are tested when a test instance is configured and skipped otherwise:
    `R2_TEST_*` (storage contract) and `TEST_REDIS_URL` (Redis store; CI runs a Redis service, locally
    `docker run --rm -d -p 6390:6379 redis:7-alpine` and `TEST_REDIS_URL=redis://127.0.0.1:6390`).
    The coverage floors must pass without them: cover the code paths with fakes too
    (`rateLimitStore.fake.test.ts` fakes the Redis client), and keep the real-service tests for what a
    fake can't prove.
  New behaviour goes into the layer it belongs to, not back into the page. The DOM parts get
  component tests; the Konva and WebGL canvases are covered by the Playwright journeys.
