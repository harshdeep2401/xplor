# XPLOR Software Audit — 2026-12-01

## Objective and scope

Assess the software that exists in this repository as of 2026-12-01: architecture, correctness boundaries, security, data handling, user-facing behavior, AI/import quality, 3D rendering, operational readiness, and developer quality (types, tests, linting, formatting, builds, and CI). This is an evidence-based audit, not a feature implementation or code remediation task.

The audit is read-only except for this report and disposable outputs created by existing checks. No Git commands will be run. No production or main-database writes, migrations, resets, or schema pushes will be run. Tests that need a database may run only after confirming the repository's test-database guard and test configuration; server integration tests and Playwright must not run concurrently. Findings will distinguish verified behavior from documentation claims and unverified assumptions.

## Rules and source-of-truth decisions

- Follow `CLAUDE.md`, `docs/05-development-guidelines.md`, and the ground rules in `docs/plans/foundations-plan.md` for security, migrations, test isolation, reporting, and command restrictions.
- Treat `CLAUDE.md` and active handoffs (`docs/plans/continue-p5.md`, `continue-p1.md`, `continue-p2.md`, `continue-p3.md`, `continue-f9.md`) as the current work state. The August and October status reports are historical snapshots.
- Current documented state: F1–F9 and P1–P3 minimum scope are complete; P5 catalog/styles is active, with P5.0 complete and P5.1 next. P6, P7, P8, and P4 are future work. This audit will verify the implementation instead of assuming those status statements are correct.
- The documentation set has known internal age/drift: `docs/06-roadmap.md` and several foundational references predate the current `home-v1` architecture and current product plan. These will be recorded as documentation findings where confirmed.
- User-level decisions, deployment credentials, live third-party services, production data, and Git history are outside the audit's safe read-only scope. Report these as unverified rather than probing or changing them.

## Audit method and evidence

Review source, schemas, configuration, tests, and documentation. Run existing verification commands only after checking their scripts and environment guards. Do not add tests or change product code. For each finding, record severity, affected area, evidence (paths and command output or test result), user impact, and a practical next action. Use these severity levels:

- **Critical:** likely compromise, data loss, or broad service outage.
- **High:** core workflow or important security boundary is broken for realistic use.
- **Medium:** material reliability, quality, or operational limitation with a viable workaround.
- **Low:** limited defect, maintenance burden, or documentation drift.
- **Info:** verified strength, caveat, or future work with no present defect established.

## Execution plan

| Step | Audit area | Work and evidence | Status |
|---|---|---|---|
| 0 | Rules and documentation | Read the repository Markdown guidance, active plans/handoffs, architecture, product, AI/model, and asset-license docs. Reconcile current instructions against historical snapshots. | Complete |
| 1 | Repository map and reproducibility | Inventory packages, entry points, scripts, CI workflows, configuration examples, generated/ignored outputs, and test layers. Inspect package scripts and safe environment guards before running checks. | Complete |
| 2 | Contracts and shared domain | Trace `home-v1`, legacy contracts, generated types, `@xplor/home`, command validation/history, and import/export conversions. Check schema/type drift and data invariants. | Complete |
| 3 | Server, API, persistence, and security | Review auth/session/authorization, validation/errors, rate limits, jobs/retries, file storage/signing, ownership, migrations, logging, and readiness. Verify code/tests; do not connect to or alter the main DB. | Complete |
| 4 | Client and 3D product quality | Review route/data flows, autosave/conflicts, command use, error states, editor interactions, accessibility/responsiveness, rendering/material/model loading, walk/collision behavior, and performance evidence. | Complete |
| 5 | AI and plan-import quality | Review model service auth/limits, image handling, detection and DXF paths, contract boundaries, evaluation methodology/results, error behavior, and model/runtime assumptions. Run only safe, bounded existing checks. | Complete |
| 6 | Assets, licensing, and supply chain | Review model/texture origins and attribution, asset pipeline/compression, dependency declarations/audit scripts, secrets handling in the working tree, and repository ignore/config patterns. Do not inspect Git history. | Complete |
| 7 | Operations and scalability | Review CI, containers, deployment assumptions, DB/storage/queue scaling, observability, recovery/backups, AI-PC availability, and documented load limits. Separate implemented safeguards from launch gaps. | Complete |
| 8 | Developer quality and verification | Inspect coverage configuration and test distribution; run the applicable existing lint/format/type/test/build checks, then safe e2e/integration checks sequentially where their test prerequisites are satisfied. Capture exact results and skipped checks. | Complete (with limitations) |
| 9 | Synthesis | Deduplicate and rank findings, map them to user impact, summarize strengths and limits, and propose a sequenced remediation backlog. No fixes are included in this audit. | Complete |

## Initial report — documentation review (Step 0)

### Confirmed from current guidance

- The project has explicit safety rules for Git, production migrations, test database isolation, LF endings, and honest verification claims.
- Current active work is catalog/style curation. The product plan places public beta readiness (P7) after P5/P6 and before the small AI editor and photoreal rendering workstreams.
- The current architecture is a monorepo: React/Vite client, Express/Prisma server, FastAPI/PyTorch AI service, shared JSON contracts, and the shared `@xplor/home` domain package.
- The latest handoffs report completion of P1 import minimum, P2 real-time realism minimum, and P3 walkthrough minimum, with measured metrics and known limitations. Those claims remain to be checked against source and repeatable verification.
- Known limitations already named by current guidance include unconfirmed account linking with Google, no laptop-class 3D performance measurement, box-based walking/collision bounds, no touch controls, some curved-wall opening limits, and a WebGL drag interaction not covered by e2e. These are audit leads, not yet independently verified findings.

### Documentation consistency findings

- **Low — roadmap and reference docs are stale.** `docs/06-roadmap.md`, `docs/01-master-reference.md`, and parts of `docs/02-backend-architecture.md` / `docs/04-feature-specification.md` describe earlier canvas/scene flows, phases, and incomplete features. Current F9/P1–P5 handoffs and `CLAUDE.md` describe `home-v1` and a later product state. Treat old documents as historical until reconciled.
- **Low — development guideline status is behind.** `docs/05-development-guidelines.md` still describes the unified home document as in progress, while the current foundation plan and F9 handoff report completion and migration. Verify the relevant implementation, then update the doc in a separate documentation task.
- **Info — historical status reports are not current evidence.** August/October reports document prior bugs and fixes from that date. They are useful context but must not be used to grade the current code without re-verification.
- **Info — P5 work is active and its handoff records its own test/build limits.** P5.0 reports existing package test runs, but no fresh full e2e or all-package baseline; this audit will perform a fresh safe verification where configuration permits.

### Step 0 outcome

Documentation review is complete. No product-code changes have been made. Step 1 begins with repository and command-safety inventory.

## Execution log

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 0 | Completed the project Markdown review; recorded current-source decisions, known documentation drift, and existing audit leads above. |

## Step 1 — repository and verification inventory

### Verified structure

- Four packages are present: `client/` (React/Vite), `server/` (Express/Prisma), `shared/home/` (`@xplor/home`), and `Ai-service/` (FastAPI/PyTorch). Shared JSON contracts and generated TypeScript types live in `contracts/`.
- CI has one workflow with separate shared, client, server, and AI-service jobs. It runs lint/format/type/test/build checks and dependency audits; server integration tests and migration checks are conditional on `TEST_DATABASE_URL`.
- The client has 11 Playwright specs and Vitest component/unit tests; the server has unit and database-backed integration projects; the shared package and AI service have their own coverage-backed suites.
- E2E is not in CI. The Playwright configuration uses one worker and a test-database guard; global setup/teardown use an `E2E=1`-guarded script that seeds catalog state and removes only users matching the `e2e-*@example.test` pattern.

### Verification safety and commands

- `server/.env.test` and `server/.env` point to different Neon endpoint IDs (`ep-old-bird-aoml3rf0` vs `ep-long-firefly-aoq8q1s7`); credentials and full URLs were not recorded. Vitest, Playwright, migration-check, and home-migration scripts independently compare the test and main endpoint IDs and refuse same-endpoint execution.
- Server `npm run check` includes typecheck, generated-contract drift check, lint, format check, and `npm test`. With `.env.test` present, Vitest includes integration tests against the test branch. CI serializes those tests because they share a database.
- `npm run db:check-migrations` replays migrations into a throwaway `migration_check` schema on the test branch and drops that schema afterward. It is safe with the verified separate test endpoint; it will not be run against `server/.env`.
- Dependencies are already installed locally for the Node packages and Python virtual environment, so existing checks can be run without installation.

### Step 1 outcome

Repository and check entry points are mapped, and test/database safeguards were inspected before verification. At that point, no test or database command had run. Step 1 was complete; Step 2 was next.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 1 | Confirmed package/test/CI layout, scripts, and separate Neon test endpoint; recorded that e2e is absent from CI. |

## Step 2 — contracts and shared domain

### Strengths verified

- `home-v1` is the canonical project document. The `@xplor/home` package is pure TypeScript and derives rooms, geometry, conflicts, scene-v1, and command history from it. Contracts are checked by Ajv on server boundaries, and generated TypeScript contract types have a CI drift check.
- Edit commands use Zod schemas and a pure `applyHomeCommand` path. The implementation includes unique-id checks, attached-opening behavior, bounded command batch sizes, item placement/clamping, conflict rejection, undo/redo, and atomic batches. Integrity checks reject duplicate ids and orphan openings when an entire document is saved.
- Ran `npm run check` in `shared/home/`: typecheck, lint, format check, and coverage suite all passed. Result: 13 test files, 110 tests passed; 98.8% statements, 93.21% branches, 100% functions, 99.75% lines.

### Finding H-01 — document schema and client validator accept different documents (Medium)

- `contracts/home-v1.schema.json` leaves string lengths unbounded for fields such as level/object ids, item names and sources, and label text. `shared/home/src/commands/commands.ts` imposes bounds (for example, ids max 200, names and label text max 200, item source max 2,000).
- The save API validates `document` against the JSON Schema via Ajv (`server/schemas/projects.ts` and `server/services/converter/validate.ts`). The client validates a loaded API response with the stricter Zod `homeSchema` (`client/src/services/apiSchemas.ts`). Therefore a document accepted and stored by the server can be rejected by the client on the next load; direct API clients or older app versions can reach this case even though current editor commands limit many of these fields.
- Evidence: schema string properties at `contracts/home-v1.schema.json:86-87,169-171,185-194`; stricter Zod bounds at `shared/home/src/commands/commands.ts:66,104,110-112`; server and client validation paths at `server/schemas/projects.ts:38-40` and `client/src/services/apiSchemas.ts:86-92`.
- Suggested remediation: decide which limits are contractual, encode the same `maxLength` bounds in JSON Schema and regenerate types, or relax the client validator. Add representative cross-validator tests for boundary lengths. No change made in this audit.

### Verification note

An optional one-off in-memory cross-validator reproduction did not start: the local `tsx -e` runner failed in Node's `os.userInfo()` with `uv_os_get_passwd returned ENOMEM` before executing the sample. The mismatch above is established from the validator definitions and call paths; it was not presented as a successful runtime reproduction. The package's full check completed normally.

### Step 2 outcome

Step 2 is complete. The shared domain has strong pure-function coverage and strict command validation, with H-01 recorded for the whole-document validation boundary. Step 3 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 2 | `@xplor/home` checks passed (110/110 tests); recorded the contract/Zod document-boundary mismatch as H-01. |

## Step 3 — server, persistence, and security

### Strengths verified

- Protected project, job, and file operations are scoped through owner checks; missing/other-owner records return 404. Admin-only system status is separated by role middleware.
- Sessions use an HttpOnly cookie, HS256-only JWT verification, token-version revocation, per-session logout revocation, renewal, SameSite/secure settings, and an Origin/Referer check for state-changing browser requests. Password reset and verification tokens are random, hashed at rest, single-use, and expiry checked.
- Request validation uses Zod; the error handler normalizes client errors and avoids exposing server internals in production. Pino redacts cookies, authorization, passwords, tokens, secrets, and private keys. Production config requires a strong JWT secret, AI shared secret, non-wildcard CORS, email provider, and enabled rate limiting.
- Uploads have route-specific size caps and byte-signature checks. Local files and R2 objects are private and served via expiring signed links. The job queue uses `FOR UPDATE SKIP LOCKED`, worker leases, bounded retries/backoff, and transactions for job completion plus import result.
- Home saves use an atomic `documentVersion` compare-and-increment, providing a sound optimistic concurrency boundary for normal editor writes.

### Finding H-02 — Firebase identity can link to a local account without verified email (High, conditional)

- `googleLogin` links a Firebase identity to an existing XPLOR user by matching the email and issues a session even if Firebase's `email_verified` claim is absent/false. It also does not check the token's Firebase sign-in provider is `google.com`.
- The integration test explicitly covers linking an existing account with no `email_verified` claim and expects a successful session. If the Firebase project allows an unverified or non-Google identity with an address matching an XPLOR local account, that identity can gain access to the account and its projects.
- Evidence: `server/controllers/authController.ts` Google-login branch; `server/tests/integration/auth.test.ts` existing-account link test.
- Suggested remediation: require a verified email and an allowed Google provider before linking; otherwise require a separately authenticated linking flow. Add tests for missing/false verification and non-Google provider claims. No change made in this audit.

### Finding H-03 — signed-in users can directly mutate their job lifecycle (Medium)

- `PATCH /api/jobs/:id/status` is mounted behind ordinary user authentication and only checks that the job belongs to that user. It permits changing a queue job to any valid state. The handler updates only `status` and optional fields; it does not establish or clear the worker lease fields.
- A user can mark their own pending detection job completed/failed so the worker will not claim it, or mark it processing with a null lease so the worker will not reclaim it. This can strand an import. The current client does not call this route; its source comment describes it as a testing/manual transition.
- Evidence: `server/routes/jobRoutes.ts`, `server/controllers/jobController.ts`, and `server/services/jobs/queue.ts` claim predicates. The integration tests exercise this state-changing endpoint as a normal user.
- Suggested remediation: remove the route if obsolete, or restrict transitions to a trusted admin/internal worker and test the queue invariants. No change made in this audit.

### Finding H-04 — deleting a project leaves its stored files behind (Medium)

- `DELETE /api/projects/:id` deletes the project row and cascaded database rows but does not call storage cleanup. Floor-plan images use a user-scoped `floor-plans/` key; imported models/textures and GLB exports use project-scoped prefixes. The separate account-deletion path cleans these prefixes, but project deletion does not.
- Result: deleted projects can leave inaccessible but retained files in local storage/R2, adding cost and retaining user data beyond the project's lifetime.
- Evidence: `server/controllers/projectController.ts` `deleteProject`; `server/services/storage/keys.ts`; `server/services/accountDeletion.ts` cleanup implementation.
- Suggested remediation: capture the project's file references/prefixes before deletion and clean storage with observable retry handling. No change made in this audit.

### Finding H-05 — floor-plan job commit can race with a concurrent document save (Medium)

- The worker checks that the project remains empty, then writes the imported document with an unconditional `tx.project.update`. Unlike the DXF import path, that update does not compare the document version it inspected. A user save that commits between the emptiness check and the update can be overwritten by the import result.
- The race window is narrow, but the outcome is loss of user edits. Normal document saves and DXF import already use a version compare.
- Evidence: `server/services/jobs/floorPlanJob.ts` commit callback; `server/services/home.ts` optimistic `updateMany`; `server/controllers/dxfController.ts` version-guarded update.
- Suggested remediation: use a conditional update against the inspected `documentVersion` and turn a zero-row update into a permanent "project changed" job result. No change made in this audit.

### Step 3 outcome

Server source review is complete. The main security/data-integrity strengths and four actionable server findings are recorded. Database-backed confirmation is deferred to Step 8, using the separately configured test branch only. Step 3 is complete; Step 4 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 3 | Reviewed auth, API ownership, validation, uploads/storage, database versioning, and queue worker; recorded H-02 through H-05. |

## Step 4 — client, save lifecycle, and 3D

### Strengths verified

- `EditorPage` owns one `useHomeDocument` history and one project save hook, while the 2D and 3D views are lazy-loaded. Both views edit the same document and undo history. Command validation and preview/dispatch behavior are centralized in `@xplor/home`.
- The 3D implementation has a deliberate quality/performance split, demand rendering, lazy scene code, measured draw-call/triangle/frame-rate budgets, PBR surfaces and lighting, and a model loader prepared for Draco, meshopt, and KTX2. Walk movement and wall/opening collision are derived from the shared document geometry.
- Accessibility affordances, labels, keyboard controls, error/loading states, and the current editor flows have unit/component and Playwright coverage. The measured P6000 results and limitations are documented in the P2/P3 handoffs and the current project notes.

### Finding H-06 — overlapping saves can create a false conflict and leave newer edits unsaved (Medium, timing-dependent)

- `useProjectHome.saveDocument` sends the current `versionRef.current` without serializing in-flight requests. Autosave is debounced by 1.5 seconds, while the Save button can also call the same function immediately. If one request remains in flight while a newer save starts, both can use the same document version. The server accepts one and returns a version conflict for the other; the hook treats any such 409 as an external-tab conflict and disables all later saves for that mounted hook.
- This can leave the latest document unsaved and display the external-change warning even though the conflicting write came from this tab. Existing `useProjectHome` tests cover sequential saves and an external conflict, but do not delay/overlap two saves.
- Evidence: `client/src/pages/home/useProjectHome.ts` (`saveDocument`, autosave effect, `saveNow`); `server/services/home.ts` version compare; `client/src/pages/home/useProjectHome.test.ts`.
- Suggested remediation: serialize writes or coalesce pending edits behind the active write, and add a delayed-response test where edits/save overlap. No change made in this audit.

### Finding H-07 — switching project IDs can briefly bind the old document to the new project (Medium, timing-dependent)

- The same `/editor/:projectId` route renders `EditorPage`; `useProjectHome` starts a new load when the route parameter changes, but does not clear the old `project`/`loaded` state, reset its save refs, cancel old requests, or check that a response still belongs to the current project. Until the new load resolves, the old document can remain editable while callbacks now use the new `projectId`; the autosave effect can consequently submit the old document under the new project ID. A late response from the prior load can also reset editor state after navigation.
- Existing hook tests mount only a fixed `p1` ID and do not cover navigation between IDs or out-of-order loads. No live repro was run; this is a source-level lifecycle risk.
- Evidence: `client/src/pages/EditorPage.tsx` uses the route parameter in the same page instance; `client/src/pages/home/useProjectHome.ts` load effect and save callback; `client/src/pages/home/useHomeDocument.ts` keeps `loaded` true after reset.
- Suggested remediation: gate rendering/saving by the loaded project ID, clear/reset state on ID changes, and ignore/cancel stale loads; add a route-change/out-of-order response test. No change made in this audit.

### Current 3D limitations (documented)

- Published measurements are from a Quadro P6000, not representative laptop hardware; no laptop-class performance result is available. Touch controls are absent, collision is box/solid-based, WebGL gizmo handle dragging lacks Playwright coverage, and the catalog has not yet been measured with compressed GLB assets. The e2e suite is not currently a CI job.

### Step 4 outcome

Step 4 is complete. The architecture and existing quality controls are strong, with two timing-dependent save/load lifecycle risks recorded for targeted regression coverage. Step 5 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 4 | Reviewed editor lifecycle, autosave, tests, accessibility signals, 3D architecture and measurements; recorded H-06 and H-07. |

## Step 5 — AI service and imports

### Strengths verified

- FastAPI's shared-secret middleware runs before multipart parsing, uses constant-time comparison, refuses missing/short secrets, and allows only liveness/readiness paths publicly (API docs can be disabled). The service has no browser CORS path by design.
- AI input has a 20 MiB byte cap and 50-million-pixel decode cap, validates actual image decoding, uses a single startup-loaded model, reports readiness separately from liveness, and returns a generic model-load error to callers while keeping detail in logs. Detection logs contain request/job IDs and timings/counts, not images or result bodies.
- The AI tests cover authorization, missing weights, upload bytes/pixels, image decoding, API response contract, detector behavior and status. The evaluation baseline documents 400 held-out plans and compares the trained detector with an oracle vectorizer; it explicitly shows the current import/vectorization ceiling and room-type limits.
- DXF accepts text DXF only, checks byte signatures, caps each upload at 30 MiB, validates parser output with Zod, allows layer selection, limits selected wall lines to 10,000 before pairwise matching, and commits the result with a document-version compare to prevent overwriting concurrent edits.

### Launch/legal provenance item

- `Ai-service/Model/ModelInfo.md` says the CubiCasa5k training-data license is believed to be CC BY-NC 4.0 and instructs treating the model as non-commercial unless verified. This is a documented provenance uncertainty that must be resolved before commercial/public launch; this audit does not determine the dataset's legal status.
- The benchmark runner uses a local dataset path (`D:\TrainXPLOR\...`), and tests needing the trained weights are skipped in CI. The committed baseline is useful evidence, but reproducing the full evaluation requires the external dataset and matching model weights.

### Scale risks to carry into operations review

- The AI segmenter serializes GPU inference with a process-local lock. The upstream server has a leased/retrying worker queue, but one AI process handles one forward pass at a time; capacity and queue/backpressure behavior need a load test on target hardware before real-user volume is promised.
- DXF parsing is synchronous in the Node request path. A 30 MiB cap and 10,000 selected-wall-line guard exist, but the parser still has to parse the complete file before that selected-layer guard runs. Load testing should include large and entity-dense drawings and observe event-loop delay/memory.

### Step 5 outcome

No direct AI authentication or file-validation defect was established in this source review. Model/data licensing and target-hardware capacity remain explicit launch gates. Step 5 is complete; Step 6 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 5 | Reviewed AI authentication, decode limits, model lifecycle, evaluation evidence, and DXF handling; recorded licensing reproducibility and capacity risks. |

## Step 6 — assets, licensing, and dependency hygiene

### Strengths verified

- The shipped Kenney Furniture Kit has a local CC0 license text. Surface textures identify ambientCG sources and CC0 1.0; three.js Basis/Draco decoder copies are identified as Apache-2.0. Catalog metadata supports explicit CC0/CC BY credits, and catalog validation requires attribution data and verifies each model/preview file exists. The app exposes a Credits page with source, author, license, and item names.
- npm lockfiles exist for client, server, and shared/home; the Python service has `uv.lock`. CI runs `npm audit --omit=dev --audit-level=high` for the Node packages. `.gitignore` excludes `.env` and `.env.*` while permitting `.env.example`; server and AI Docker ignore files also exclude env files. AI weights are mounted read-only and excluded from the image.
- The trained model weights are present locally as `Ai-service/Model/best.pt` (~190 MB), but the documented deployment mounts them at runtime rather than baking them into the image.

### Gaps to carry into release readiness

- The model card's CubiCasa5k license uncertainty from Step 5 remains the principal asset provenance gate. Keep the model unavailable for commercial use until provenance/permissions are verified and documented.
- CI's dependency audit covers shipped Node dependencies only. There is no Python vulnerability audit, container image scan, SBOM artifact, or automated secret scan visible in the workflow/config reviewed. Lockfiles and image separation reduce drift, but do not replace these release controls.
- No Git command was run, so this audit did not inspect repository index/history to prove whether any ignored local env file was ever committed. Ignore rules were reviewed, and secret values were not opened or copied into this report.

### Step 6 outcome

Asset crediting and lockfile discipline are in place. Model-data provenance and broader software supply-chain scanning remain release-readiness work. Step 6 is complete; Step 7 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 6 | Reviewed furniture/texture/decoder credits, catalog validation, lockfiles, CI audits, env ignore rules, and AI weight handling. |

## Step 7 — operations and scalability

### Strengths verified

- The server has `/live` and database-backed `/ready`, validated startup configuration, structured request IDs/logging, optional scrubbed Sentry reporting, a retained security audit log with daily purge, graceful worker stop, and health checks in the local Docker stack.
- The PostgreSQL job queue uses atomic `FOR UPDATE SKIP LOCKED` claims, renewable-by-lease ownership, bounded retry/backoff, and transactionally commits job completion with import side effects. The schema has queue-oriented indexes. It can be run by multiple worker processes without intentionally double-claiming the same job.
- Private user uploads use a storage interface, expiring signed access, and local/R2 drivers. R2 is validated when selected. Rate limiting supports a shared Redis store with timeout and per-process fallback; production requires rate limiting to be on. CI serializes tests that share the DB.
- Product-plan P7 already names the launch architecture: managed API/static client, production DB, R2, named AI tunnel, quotas, email verification, legal pages, confirmed backups/restore, error tracking, and uptime monitoring.

### Finding H-08 — project and job lists are unpaginated (Medium)

- `GET /api/projects` fetches every project for the signed-in user, then signs every stored floor-plan URL before returning the response. `GET /api/jobs` likewise returns every matching job. Neither query has a limit/cursor, and both request schemas have no pagination fields.
- Response size, database work, and URL-signing work grow with a user's full history. This is manageable for early use but creates avoidable latency/memory growth as accounts accumulate projects and jobs.
- Evidence: `server/controllers/projectController.ts` `getProjects`; `server/controllers/jobController.ts` `getJobs`; `server/schemas/jobs.ts`; `Project`/`Job` indexes in `server/prisma/schema.prisma`.
- Suggested remediation: add stable cursor pagination and client continuation/loading behavior; retain owner filters and order by an indexed stable key. No change made in this audit.

### Finding H-09 — multi-instance production behavior is not enforced by configuration (Medium, deployment-dependent)

- `RATE_LIMIT_STORE` defaults to `memory`, and production validation only requires `RATE_LIMIT=on`; multiple API instances can therefore each enforce an independent limit. The code supports Redis, but production startup does not require it for multi-instance deployments.
- `STORAGE_DRIVER` defaults to `local` and production validation does not require R2. Local disk can be appropriate for a durable single host, but uploaded files are not shared between API instances and can disappear when an ephemeral host is replaced. The compose volume is for local parity, not an asserted production volume.
- Evidence: `server/config/env.ts`; `server/services/rateLimitStore.ts`; `server/services/storage/index.ts`; P7 deployment requirements in `docs/plans/product-plan.md`.
- Suggested remediation: document supported deployment topologies and fail production startup unless the selected topology has shared rate limits and durable/shared file storage (or explicitly constrain it to one durable instance). No change made in this audit.

### Operational readiness gaps (not yet verified in a live deployment)

- No server/API load-test harness was found; the `client/perf` suite measures 3D rendering and interaction stability, not concurrent API/database/user load. No capacity target or SLO is documented for ordinary API use, the DB-backed job queue, or the one-at-a-time AI inference process.
- The P7 checklist is not marked complete in current plans. This repo review cannot verify production secrets, email delivery, DNS/domain, deployed Sentry configuration, actual Neon backup/PITR settings, restore drills, or AI tunnel uptime. The API `/ready` checks PostgreSQL only; AI availability is surfaced separately and queued jobs retry on failures.
- Product quotas (e.g. detections per user/day), onboarding, legal/trust pages, and confirmed recovery procedures are future launch work. Rate limits are abuse controls, not per-user product quotas.

### Step 7 outcome

The code has useful single-service and worker reliability controls, but a production topology, capacity target, and recovery proof are not established by repository evidence. H-08 and H-09 are recorded; Step 7 is complete and Step 8 verification is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 7 | Reviewed deployment/runtime, worker/DB, storage/rate-limit scaling, monitoring/recovery, and list endpoint behavior; recorded H-08/H-09 and P7 readiness gaps. |

### Finding H-10 — client dependency audit fails its high-severity gate (Medium; reachability-qualified)

- On 2026-12-01, `npm audit --omit=dev --audit-level=high` in `client/` exited 1 with three advisories: one critical `cross-spawn@7.0.6` (CVE-2026-137199) and two high advisories on `react-router@7.18.4` / `react-router-dom@7.18.4` (CVE-2026-139995 and CVE-2026-139996). Shared/home and server returned zero vulnerabilities under the same audit level.
- `cross-spawn` is present under `@react-three/drei` via `cross-env` in the dependency tree; it is also present under dev tooling. The app source does not call `cross-spawn` or `cross-env`, and the deployed client is a BrowserRouter SPA with no Node server-side rendering. The command-injection advisory requires Windows batch-file execution with attacker-controlled arguments, so the audit did not establish an exploitable application path.
- The React Router advisories affect versions below 7.18.5. The SSR route-discovery advisory applies to Framework/RSC modes; the prototype-pollution advisory applies to Framework mode and attacker-controlled serialized data. The app uses `BrowserRouter`/`Routes` and Vite static output, not those modes. These conditions lower demonstrated reachability, but the lockfile still fails CI's high-severity dependency gate.
- Evidence: `client/package-lock.json` resolves React Router 7.18.4 and cross-spawn 7.0.6; `client/src/main.tsx` uses `BrowserRouter`; `npm explain` traces the dependency paths. Primary advisories: [cross-spawn GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [React Router GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f), and [React Router GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj).
- Suggested remediation: update the lockfile to patched releases (React Router 7.18.5 or later; cross-spawn 7.1.0 or later if it remains in the tree), run client checks, and rerun the production dependency audit. No dependency or product code changes made in this audit.

## Step 8 — developer quality and verification

### Results

- `shared/home`: `npm run check` passed earlier in Step 2: typecheck, lint, format, and 110 tests; coverage 98.80% statements, 93.21% branches, 100% functions, 99.75% lines.
- `client`: `npm run lint`, `npm run format:check`, `npm run test:coverage`, and `npm run build` passed. Vitest: 49 files, 319 tests; 99.30% statements, 94.28% branches, 99.25% functions, 99.82% lines. Vite transformed 3,001 modules and produced separate lazy editor/3D chunks.
- `server`: `npm run typecheck` and `npm run lint` passed. `npm run test:coverage` passed against the isolated test DB branch: 44 files, 297 passed, 5 skipped; 95.17% statements, 84.64% branches, 96.50% functions, 96.33% lines. The first sandbox attempt could not reach the DB; after the required network approval, the same command completed successfully. No main DB was used.
- `server`: `npm run format:check` failed only for `scripts/pipeline/polyhaven.ts` (Prettier formatting mismatch). No formatter was run in write mode.
- `Ai-service`: `ruff check`, `ruff format --check`, strict `mypy`, and pytest passed. Result: 102 tests passed, one Starlette deprecation warning; 94.94% coverage against a 94% threshold. Pytest initially could not enumerate the protected user temp directory; rerunning with `--basetemp` inside the workspace and cache plugin disabled passed.
- Live `npm audit --omit=dev --audit-level=high`: shared/home 0 vulnerabilities, server 0, client 3 reported advisories (H-10). The client command exits nonzero and therefore currently fails the matching CI gate.

### Checks blocked by the local runner

- `server` contract-type drift check and `npm run db:check-migrations` both failed before executing project code: the only installed Node runtime is 24.21.0 and the `tsx` launcher throws `uv_os_get_passwd returned ENOMEM` in `os.userInfo()`. The throwaway-schema migration command did not connect to the DB or create/drop a schema.
- Playwright e2e was not run: its global setup invokes `node --import tsx` for DB preparation and its API web server uses `npm start`/tsx, both blocked by the same launcher failure. The suite remains absent from CI as already recorded in Step 1.
- Full 3D GPU performance was not rerun; current documented figures target a Quadro P6000 and do not substitute for representative laptop results. No server load test was run because no API load harness or target capacity was found.

### Step 8 outcome

Core package checks pass for shared/home, client, server type/lint/tests, and AI service. Remaining verification failures are one server formatting issue, a client dependency audit failure, and runner-dependent contract/migration/e2e checks. Step 8 is complete with these limitations recorded; Step 9 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 8 | Ran package checks, builds, coverage suites, and live Node dependency audits; recorded pass counts, advisories, formatting failure, and Node/tsx blockers. |

## Step 9 — synthesis and remediation order

### Overall assessment

The project has a solid, unusually explicit engineering foundation for an early product: a shared validated document model, strict TypeScript/Python typing, strong package-level coverage floors, CI checks, auth and ownership controls, private signed uploads, an optimistic save version, a leased/retrying job queue, AI input bounds, a measured 3D renderer, and documented asset credits. This is materially above a prototype built without contracts or automation.

It is not yet evidenced as ready for broad real-user or commercial launch. The highest practical risks are account-linking policy, possible data loss in editor/import races, a user-facing job-state mutation route, incomplete cleanup of deleted-project files, unbounded history endpoints, the failing client dependency audit gate, unresolved model-data licensing, and unverified production backup/restore, quotas, storage/rate-limit topology, and capacity. Audit findings are source-based unless a test result is explicitly given; timing-dependent races were not reproduced in a running browser.

### Prioritized backlog

1. **Before inviting external users:** require verified Google identity/provider before account linking (H-02); restrict/remove the general-user job status mutation route (H-03); repair/serialize client save and project-switch lifecycle (H-06/H-07); make floor-plan import commit version-conditional (H-05); clean stored files on project deletion (H-04); move the client dependency tree to patched versions and make the audit gate pass (H-10).
2. **Before scaling usage:** add cursor pagination for project/job lists (H-08); decide and enforce supported storage/rate-limit topology for single vs multiple API instances (H-09); add an API/job/AI load test with explicit expected capacity and saturation behavior; measure 3D on representative laptop hardware.
3. **Before commercial/public launch:** verify the AI training dataset/model license and permitted use; complete product quotas, production R2/Redis/email/Sentry/domain configuration, database backup and restore drill, uptime checks, and legal/trust pages from P7.
4. **Quality follow-up:** align the `home-v1` JSON Schema with stricter client Zod bounds (H-01); fix the one Prettier mismatch; run contract generation, migration check, and e2e in a supported Node 22 environment; add e2e to CI; reconcile stale roadmap/development docs; add Python/container vulnerability and secret scanning or document the chosen equivalent.

### Closure

No product code, dependencies, schema, or configuration were changed. This audit report is the only intended repository change. Findings remain open for the project team to prioritize and fix in a separate implementation pass. Step 9 is complete.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 9 | Consolidated findings and strengths into a prioritized beta/public-launch backlog; audit complete. |

### Finding index

| ID | Severity | Finding |
|---|---|---|
| H-01 | Medium | Contract JSON Schema and client Zod limits differ |
| H-02 | High, conditional | Google/Firebase account linking does not require verified email/provider |
| H-03 | Medium | Ordinary users can mutate their job lifecycle state |
| H-04 | Medium | Project deletion leaves stored files behind |
| H-05 | Medium | Floor-plan job commit can overwrite a concurrent document save |
| H-06 | Medium, timing-dependent | Overlapping editor saves can cause false conflict and unsaved edits |
| H-07 | Medium, timing-dependent | Route project switch can briefly save the prior document to the new project |
| H-08 | Medium | Project and job list endpoints are unpaginated |
| H-09 | Medium, deployment-dependent | Production permits per-instance limits and local-only file storage |
| H-10 | Medium, reachability-qualified | Client dependency audit fails on reported advisories |

No Critical finding was established in this repository audit. H-02 and H-10 merit prompt review because they concern identity security and dependency advisories, with the conditional reachability described in their evidence sections.