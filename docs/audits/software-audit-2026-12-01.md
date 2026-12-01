# XPLOR Software Audit â€” 2026-12-01

## Objective and scope

Assess the software that exists in this repository as of 2026-12-01: architecture, correctness boundaries, security, data handling, user-facing behavior, AI/import quality, 3D rendering, operational readiness, and developer quality (types, tests, linting, formatting, builds, and CI). This is an evidence-based audit, not a feature implementation or code remediation task.

The audit is read-only except for this report and disposable outputs created by existing checks. No Git commands will be run. No production or main-database writes, migrations, resets, or schema pushes will be run. Tests that need a database may run only after confirming the repository's test-database guard and test configuration; server integration tests and Playwright must not run concurrently. Findings will distinguish verified behavior from documentation claims and unverified assumptions.

## Rules and source-of-truth decisions

- Follow `CLAUDE.md`, `docs/05-development-guidelines.md`, and the ground rules in `docs/plans/foundations-plan.md` for security, migrations, test isolation, reporting, and command restrictions.
- Treat `CLAUDE.md` and active handoffs (`docs/plans/continue-p5.md`, `continue-p1.md`, `continue-p2.md`, `continue-p3.md`, `continue-f9.md`) as the current work state. The August and October status reports are historical snapshots.
- Current documented state: F1â€“F9 and P1â€“P3 minimum scope are complete; P5 catalog/styles is active, with P5.0 complete and P5.1 next. P6, P7, P8, and P4 are future work. This audit will verify the implementation instead of assuming those status statements are correct.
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
| 0 | Rules and documentation | Read the repository Markdown guidance, active plans/handoffs, architecture, product, AI/model, and asset-license docs. Reconcile current instructions against historical snapshots. | Complete â€” findings below |
| 1 | Repository map and reproducibility | Inventory packages, entry points, scripts, CI workflows, configuration examples, generated/ignored outputs, and test layers. Inspect package scripts and safe environment guards before running checks. | In progress |
| 2 | Contracts and shared domain | Trace `home-v1`, legacy contracts, generated types, `@xplor/home`, command validation/history, and import/export conversions. Check schema/type drift and data invariants. | Pending |
| 3 | Server, API, persistence, and security | Review auth/session/authorization, validation/errors, rate limits, jobs/retries, file storage/signing, ownership, migrations, logging, and readiness. Verify code/tests; do not connect to or alter the main DB. | Pending |
| 4 | Client and 3D product quality | Review route/data flows, autosave/conflicts, command use, error states, editor interactions, accessibility/responsiveness, rendering/material/model loading, walk/collision behavior, and performance evidence. | Pending |
| 5 | AI and plan-import quality | Review model service auth/limits, image handling, detection and DXF paths, contract boundaries, evaluation methodology/results, error behavior, and model/runtime assumptions. Run only safe, bounded existing checks. | Pending |
| 6 | Assets, licensing, and supply chain | Review model/texture origins and attribution, asset pipeline/compression, dependency declarations/audit scripts, secrets handling in the working tree, and repository ignore/config patterns. Do not inspect Git history. | Pending |
| 7 | Operations and scalability | Review CI, containers, deployment assumptions, DB/storage/queue scaling, observability, recovery/backups, AI-PC availability, and documented load limits. Separate implemented safeguards from launch gaps. | Pending |
| 8 | Developer quality and verification | Inspect coverage configuration and test distribution; run the applicable existing lint/format/type/test/build checks, then safe e2e/integration checks sequentially where their test prerequisites are satisfied. Capture exact results and skipped checks. | Pending |
| 9 | Synthesis | Deduplicate and rank findings, map them to user impact, summarize strengths and limits, and propose a sequenced remediation backlog. No fixes are included in this audit. | Pending |

## Initial report â€” documentation review (Step 0)

### Confirmed from current guidance

- The project has explicit safety rules for Git, production migrations, test database isolation, LF endings, and honest verification claims.
- Current active work is catalog/style curation. The product plan places public beta readiness (P7) after P5/P6 and before the small AI editor and photoreal rendering workstreams.
- The current architecture is a monorepo: React/Vite client, Express/Prisma server, FastAPI/PyTorch AI service, shared JSON contracts, and the shared `@xplor/home` domain package.
- The latest handoffs report completion of P1 import minimum, P2 real-time realism minimum, and P3 walkthrough minimum, with measured metrics and known limitations. Those claims remain to be checked against source and repeatable verification.
- Known limitations already named by current guidance include unconfirmed account linking with Google, no laptop-class 3D performance measurement, box-based walking/collision bounds, no touch controls, some curved-wall opening limits, and a WebGL drag interaction not covered by e2e. These are audit leads, not yet independently verified findings.

### Documentation consistency findings

- **Low â€” roadmap and reference docs are stale.** `docs/06-roadmap.md`, `docs/01-master-reference.md`, and parts of `docs/02-backend-architecture.md` / `docs/04-feature-specification.md` describe earlier canvas/scene flows, phases, and incomplete features. Current F9/P1â€“P5 handoffs and `CLAUDE.md` describe `home-v1` and a later product state. Treat old documents as historical until reconciled.
- **Low â€” development guideline status is behind.** `docs/05-development-guidelines.md` still describes the unified home document as in progress, while the current foundation plan and F9 handoff report completion and migration. Verify the relevant implementation, then update the doc in a separate documentation task.
- **Info â€” historical status reports are not current evidence.** August/October reports document prior bugs and fixes from that date. They are useful context but must not be used to grade the current code without re-verification.
- **Info â€” P5 work is active and its handoff records its own test/build limits.** P5.0 reports existing package test runs, but no fresh full e2e or all-package baseline; this audit will perform a fresh safe verification where configuration permits.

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

Repository and check entry points are mapped, and test/database safeguards were inspected before verification. No test or database command has run yet. Step 1 is complete; Step 2 is in progress.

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
- Suggested remediation: use a conditional update against the inspected `documentVersion` and turn a zero-row update into a permanent “project changed” job result. No change made in this audit.

### Step 3 outcome

Server source review is complete. The main security/data-integrity strengths and four actionable server findings are recorded. Database-backed confirmation is deferred to Step 8, using the separately configured test branch only. Step 3 is complete; Step 4 is in progress.

| Date | Step | Result |
|---|---|---|
| 2026-12-01 | 3 | Reviewed auth, API ownership, validation, uploads/storage, database versioning, and queue worker; recorded H-02 through H-05. |
