# XPLOR: context for Claude

This file is loaded automatically at the start of every Claude Code session in this repo. It carries
the working rules and project context that would otherwise live in one person's private memory.
Keep it short and current. Detail belongs in `docs/`.

## What this is

XPLOR turns floor-plan images (and later DXF/DWG) into an editable 2D drawing and a furnished 3D
scene. Target users are homeowners; the goal is a public beta.

Monorepo on Windows:
- `client/`: React 19, Vite 8, TypeScript strict, Tailwind. Konva 2D editor, react-three-fiber 3D editor.
- `server/`: Express 5, Prisma 6, Neon Postgres, run with `tsx`.
- `Ai-service/`: FastAPI + PyTorch (MiT-B3 segmentation), managed with `uv`.
- `contracts/`: JSON Schemas (home-v1 = the stored document; scene-v1 derived; canvas-v2 the detection
  bridge and legacy reads; detection-v1) shared by all three; TS types are
  generated into `contracts/ts/` (`npm run contracts:types`).

## Read first

1. `docs/05-development-guidelines.md`: **the rulebook** (code style, validation, errors, testing,
   logging, security, migrations, where things live).
2. `docs/plans/foundations-plan.md`: the current work plan. Read §0 (ground rules), §1 and the
   **Progress table** first. Work one workstream at a time, then STOP so the user can review and commit.
3. `docs/plans/product-plan.md`: the product roadmap that follows the foundations plan.
4. **Editors (F9, done):** `docs/plans/f9-home-document-design.md` (one home-v1 document for 2D +
   3D, shared package `shared/home` = `@xplor/home`) and `docs/plans/continue-f9.md` (how it was built,
   findings). Read the design and the "One home document" / "One editor page" parts of `docs/05`
   before touching the editors or the plan data.
5. `docs/06-roadmap.md` (history), `contracts/README.md`.

## Hard rules (from the user, learned the hard way)

1. **Never run any git command**, not even `status`, `diff` or `log`. The user does all git. Tell them
   what to commit. Rename or move files with plain file operations, never `git mv`.
2. **Never touch the main database destructively.** Never run `prisma migrate dev`, `migrate reset` or
   `db push` against `server/.env`'s `DATABASE_URL`. Main gets migrations only through
   `npm run db:deploy`, and only after the user says yes in chat.
3. **Tests use the Neon test branch** (`server/.env.test`, or `TEST_DATABASE_URL` in CI). Test configs
   refuse to run if it is the same Neon endpoint as `server/.env`. Keep that guard.
4. **Migration commands use Neon's direct host** (hostname without `-pooler`). Through the pooler,
   Prisma's session settings leak onto pooled connections. Pattern: `server/scripts/checkMigrations.ts`.
5. **LF line endings everywhere** (`.gitattributes` has `eol=lf`). Never preserve CRLF when editing.
6. **Ask before decisions that are the user's** (marked **ASK USER** in the plans): product behaviour,
   paid services, deleting data or tables, anything outward-facing. Give a recommendation with the question.
7. **Report honestly.** Say what was verified (with numbers) and what was not. Never claim a check
   passed without running it.
8. Keep `npm run check` green in `client/` and `server/`. Raise coverage floors, never lower them.

## Environment quirks

- **Shell:** bash heredocs often fail here, and a python `str.replace` edit can silently not match
  (verify it applied). Create files with the Write tool and edit with the Edit tool.
- **Prisma client lock:** the user usually runs `npm run dev` in `server/`, which locks
  `node_modules/.prisma/client/query_engine-windows.dll.node`, so `prisma generate` can fail and the
  client goes stale silently (wrong defaults/types, no error). After any `schema.prisma` change,
  compare `node_modules/.prisma/client/schema.prisma` with `prisma/schema.prisma`. If generate is
  locked, ask before stopping the dev server.
- **Migrations:** generate with `prisma migrate diff --from-migrations prisma/migrations
  --to-schema-datamodel prisma/schema.prisma --shadow-database-url <test-branch DIRECT url with
  schema=migration_check> --script`; apply to the test branch with `prisma migrate deploy` using the
  direct URL; then `npm run db:check-migrations`.
- **One shared test database:** never run server integration tests and Playwright e2e at the same time.
- Full server `npm run check` ≈ 4 min; full e2e (`client`, `npm run e2e`) ≈ 4 min. Run them in the
  background.
- `client/src/App.test.tsx` used to time out in full runs (a 1 s wait for a lazy page); fixed
  2026-11-28 with a 5 s wait. If it fails now, treat it as real.
- `shared/home` (`@xplor/home`) needs its own `npm install` before client or server will run.
- **Browser checks:** Chrome on the user's PC (`DESKTOP-SV12RMI`; the other connected browser can't
  reach its localhost) via the Chrome extension. Chrome autofills the user's real account on `/login`;
  **never submit that form**. Register a throwaway user through `POST /api/auth/register` instead (the
  session is now an httpOnly cookie, so drive the login in the page or set the cookie in the context),
  and delete it afterwards. Prefer Playwright (`client/e2e`) for repeatable checks.

## Deployment topology and constraints

- All development is on the user's Windows PC (Quadro P6000, Pascal sm_61, so torch needs a cu126
  build). The repo must stay runnable by anyone on Windows (uv for Python, npm for Node).
- Target: Express server and client go to the cloud. The AI service (FastAPI + trained model) stays on
  this PC and is reached through a Cloudflare Tunnel.
- The model runs directly in PyTorch: **no ONNX**. **No OpenCV fallback**: if the model can't load,
  the AI service reports itself unavailable. Weights (`Ai-service/Model/best.pt`) are shared via Google
  Drive, not git.

## Product decisions already made (don't re-ask)

Homeowners first; user + Claude, public beta goal; free licensed 3D content; inputs = clean images +
DXF/DWG; AI editor small, model swappable by config (Gemini free API for dev/demos only, local LLM or paid tier for users; `docs/plans/continue-p8.md`); managed hosting at roughly $0–25/mo;
free beta with per-user quotas; multi-floor later. Full table in `docs/plans/product-plan.md` §1.
Order: foundations F1–F9 first (F10, e2e in CI, only if asked), then P1 import accuracy → P2 realism →
P3 walkthrough → P5 catalog/styles → P6 suggestions v2 → P7 public launch → P8 small AI editor → P4
photoreal stills.

## Code conventions (short)

One repo-wide style: single quotes, no semicolons, width 100 (Prettier + ESLint, zero warnings). Zod
for env, requests and responses. Errors are thrown from `server/errors/` and answered as
`{ message, code, details? }`. pino logging with request ids; never log secrets or personal data.
Pure logic lives in `client/src/editor/`, hooks in `client/src/pages/<area>/`, rendering in
`client/src/components/`. Tests: Vitest unit + integration (server, Supertest), RTL + MSW (client),
Playwright e2e. Details in `docs/05`.

## State (as of 2026-12-04)

**Foundations F1–F9 are done** (code committed through F9 H5). **P1 (accurate plan import,
`docs/plans/product-plan.md` §P1): minimum done 2026-11-29** (eval on stored plans, wall clean-up,
even thickness, openings fitted, DXF import server + client). Plan, decisions, results and findings:
**`docs/plans/continue-p1.md`**. OCR (stretch) deferred by the user. **P2 (realism,
§P2): minimum done 2026-11-30** (light, AO and High / Low quality, PBR floors and walls with
exterior faces, ceilings, doors and windows, GPU budget + screenshot baselines in e2e, on-demand
frames and shadows): **`docs/plans/continue-p2.md`**; stretch (time-of-day, style materials) not
started. **P3 (walkthrough, §P3): minimum done 2026-11-30** (furniture placed in 2D, walk
logic in `@xplor/home` `walk.ts`, Edit / Walk / Dollhouse switch, walk-mode look, dollhouse
cutaway, navbar "Walk through"): **`docs/plans/continue-p3.md`**; stretch (touch controls,
guided tour) not planned. **Now: P5 catalog / styles** (§P5): live handoff
**`docs/plans/continue-p5.md`** (user's answers 2026-11-30: R2 storage, CC0 + CC-BY, project
style + library filter, restyle in the minimum; P5.0 measure, P5.1 loader + credits, P5.2
asset pipeline (`npm run catalog:build`) and P5.3 sourcing done 2026-12-01: 95 items from Poly
Haven + Sketchfab, not seeded yet (style `classic` added; Sketchfab fetched once with
`SKETCHFAB_API_TOKEN`, never a runtime dependency); P5.4 styles done 2026-12-01 (home-v1
`style` + `setStyle`, library filter, style-first suggestions, floor + wall paint per style);
P5.5 restyle done 2026-12-01 (`POST /:id/restyle` plans one batch command, one undo; kept
pieces reported); P5.6 done 2026-12-03 (catalog on the public R2 bucket via
`npm run catalog:publish`, both catalogs seeded in test DBs, default style `modern`, budget
with real models inside the ceilings). **Main DB seeded with both catalogs 2026-12-03 (user's yes).**
**Now: P6 suggestions v2** (§P6): live handoff **`docs/plans/continue-p6.md`** (user's answers
2026-12-03: group card + singles, panel in 2D and 3D, never move existing pieces, metrics on the
labelled test plans, v2 default once it beats v1; **order fixed by the user: P6, then P8, then P7**;
P6.0 measure done 2026-12-04, v1 baseline in `server/scripts/suggestions-baseline.json`;
P6.1 scoring done 2026-12-04: `rules-v2` (`scoredPlacement.ts`) beats v1 on every metric, v1
still the default until P6.4; P6.2 groups done 2026-12-04: rooms' answers carry `groups`
(`rules.ts` `GROUPS`), added with "Add all" then the singles they match v2's quality with more
pieces); P6.3 panel done 2026-12-04: set cards + "Add all" (one `addItems`) above the singles,
in 2D and 3D; walls reaching into a room are obstacles, 0 refused adds on the eval); **P6.4 done
2026-12-04: P6 minimum done** (`rules-v2` the default, `RECOMMENDER=rules-v1` for comparison;
suggestions run on a worker thread, `services/recommender/thread.ts`; style share measured, the
user chose clean layout before style). **Now: P8 small AI editor** (the user's order; live handoff **`docs/plans/continue-p8.md`**;
P8.0 measure done 2026-12-04: intent-v1, `services/assistant/` with the `openai-compatible`
adapter (`LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`), `npm run eval:assistant` (56 requests),
baseline `gemini-3.5-flash-lite` 98.2%; `gemini-3.5-flash` free tier = 20 requests/day;
P8.1 resolve done 2026-12-04: `services/assistant/resolve.ts`, intent-v2 / prompt-v2 (`what:
other` refused by name), eval 56 / 56; P8.2 API done 2026-12-04: `POST /api/projects/:id/assistant`,
`LLM_TIMEOUT_MS` = whole-request budget, 503 `ASSISTANT_OFF` / `ASSISTANT_UNAVAILABLE`, quota
`ASSISTANT_LIMIT_PER_HOUR` (answered requests only, 50/hour); P8.2b fallback done 2026-12-04:
`LLM_FALLBACK_MODEL` (`gemini-3.1-flash-lite`, 55 / 56) asked only when the main model is not
available, main gets 60% of the budget; panel always shown; P8.3 panel done 2026-12-04:
`useAssistant` held by `EditorPage`, `AssistantPanel` above Suggestions in 2D and 3D, preview via
`editor.preview`, Apply = one undo step, e2e against `e2e/fakeLlm.mjs`; P8.4 local model parked
by the user 2026-12-05: chain main → fallback → local built, off unless `LLM_LOCAL_*` set; Gemma
download, eval and tunnel route later; **P8 minimum done 2026-12-05. Now: P7 deployment**:
live handoff **`docs/plans/continue-p7.md`**, user guide **`docs/guides/deploy-render.md`**; user's
answers 2026-12-05: no domain, so ONE Render service serves API + built client (`CLIENT_DIR`, CSP in
`services/webApp.ts`), AI service reached privately through the tailnet (Render joins it in userspace mode,
`server/scripts/render-start.sh`; the PC uses `tailscale serve`; public Funnel failed from Render); all keys rotated 2026-12-05 (Firebase now the
user's own project); P7.1 code done, not deployed yet). The Progress table in
`docs/plans/foundations-plan.md` is the source of truth for F1–F9. Decisions from F1–F9:
- Data: `AuditLog`, `SubscriptionPlan`, `UserSubscription`, `VrOutput` kept; `EditorSession` and
  `UserAsset` dropped. `AuditLog` holds security events since F7 (`services/audit.ts`, 90-day purge).
- Storage (F5): private files, signed links on read, local driver for dev/tests and R2 for production.
  Started fresh (no migration of old uploads). The furniture catalog stays public in `server/public`.
- Auth (F6): httpOnly cookie session (`xplor_session`), sliding 7 days, logout revokes the token id,
  CSRF = SameSite + Origin check (no CSRF token), Resend for email, email confirmation does not block
  use. The first admin is made with `npm run user:role -- <email> admin`.
- Runtime (F7): rate limits count in memory, or in any Redis via `RATE_LIMIT_STORE=redis` +
  `REDIS_URL` (no provider chosen yet). Error tracking is Sentry, off unless `SENTRY_DSN` /
  `VITE_SENTRY_DSN` is set; reports are scrubbed (user id only). `/ready` never checks the AI service.
- AI service (F8): `uv run python scripts/check.py` = ruff + mypy + pytest with coverage floor. Detection
  changes are measured with `eval/evaluate.py` against the committed `eval/baseline.json`; the labelled
  plans live in `D:/TrainXPLOR/data/processed/{val,test}` (tune on val, report on test). The eval runs
  detections through the server's import via `server/scripts/evalImport.ts`.
- **Home document (F9):** a project is ONE `home-v1` document (`Project.document`, metres) that the 2D
  and 3D views of one editor page (`/editor/:id`, 2D/3D switch, shared undo, opens in `lastView`) edit
  through `@xplor/home` commands (`shared/home`). Rules live in `applyHomeCommand`: openings sit on a
  wall, furniture stays in the area, no NEW conflict (in a wall, overlapping), wall changes may not
  strand furniture. Rooms, conflicts and the 3D scene (scene-v1) are derived, never stored. The floor-plan
  import writes the document (detection → canvas-v2 bridge → `legacyToHome`). The old canvas save,
  `/convert` and `/scene` endpoints are gone; `Project.canvas` and `Scene` are read-only legacy data.
- **Main database:** all migrations are applied (F6 on 2026-11-27, F9 `20261128120000_home_document`
  on 2026-11-29, both with the user's yes, through the direct host). `npm run home:migrate --
  --db=main` dry run (2026-11-29): 70 projects, all would migrate, 1 note (one old-format 3D scene whose
  furniture can't be carried over), 0 failures. `--apply` run 2026-11-29 with the user's yes: all 70
  projects now have a stored document (a re-run reports 70 already migrated).
- Open decision for the user: whether to drop the legacy
  `Project.canvas` column and `Scene` table later (keep them read-only for now: dropping deletes data).
- Production refuses to start without `MAIL_DRIVER=resend`, `RESEND_API_KEY`, a real `MAIL_FROM`
  and `APP_URL`.
- **Before going live (user's reminder, 2026-12-03): rotate EVERY key and secret** (R2 token: its
  values were printed into a Claude session on 2026-12-03; Sketchfab, Firebase, Resend, JWT,
  `FASTAPI_SECRET`, database passwords). Remind the user when P7 / launch work starts.
  **Done by the user 2026-12-05** (all but Sketchfab, which the deployed site never uses; Firebase
  moved to the user's own project, the friend must still delete the old key).
- Open items for the user: check git history for a committed real `.env` (rotate anything that leaked);
  the local `JWT_SECRET` is weak (production refuses it); a CI `TEST_DATABASE_URL` secret may not be set.
- Known gap (in docs/05): an unconfirmed local account can be linked by a later Google sign-in for
  the same address.
- Known editor limits after F9: shapes, lights and model files are added in 3D only (furniture
  from the library can be added in both views since P3.0); windows on curved walls are drawn
  straight in 2D and not cut into curved walls in 3D; the handles' mouse drag on the WebGL canvas
  is not covered by e2e. After P3: boundaries (walking and conflicts) are boxes, not the model's
  shape; curved walls block whole when walking (no door drawn there); cut walls in the dollhouse
  cast no shadow (the user's choice); interior walls never hide; no touch controls (desktop keyboard + mouse only).

## Definition of done for a workstream

Server `npm run check` (includes the contracts check) and `db:check-migrations` when the schema
changed; client `npm run check`, `npm run build` and `npm run e2e`: all green and reported with
numbers. New behaviour has tests at the right level. `docs/05`, `.env.example` and `contracts/README.md`
updated where relevant, and the plan's Progress table updated. Finish with a short report (what
changed, what was verified and what was not, files to commit, decisions needed), then stop.
