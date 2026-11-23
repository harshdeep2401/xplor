# Continue from F6 — handoff prompt for a new chat

Paste everything below the line into a new Claude Code chat opened in `C:\xplor`.

---

Continue the foundations plan: read docs/plans/foundations-plan.md (§0 ground rules, §1, and
the Progress table first, fully), then start F7 (runtime foundations: shared rate limits,
observability). Work this one workstream and STOP so I can review and commit. When F7–F9 are
done, continue with docs/plans/product-plan.md.

## State

- F1–F6 are done. F6 (auth and accounts, finished 2026-11-15, may still be uncommitted):
  - The session is an httpOnly cookie (`xplor_session`) with a sliding 7-day expiry. No token is in
    JS, `localStorage` or response bodies, and Bearer headers are no longer accepted.
  - Logout revokes the token id (`RevokedSession`). `User.tokenVersion` signs a user out everywhere.
  - CSRF = SameSite + Origin/Referer check (`originCheck` in `middleware/security.ts`).
  - `User.role` (`user` | `admin`) with `requireAdmin` on `/api/system/status`.
  - Password reset + email confirmation: hashed single-use `AuthToken`, `services/mailer` with
    `MAIL_DRIVER=log|file|resend`, and production requires `resend`.
  - Delete account uses `storage.deletePrefix`.
  - Client pages: Forgot / Reset / VerifyEmail / Account.
- Decisions already made, don't re-ask: Resend for email; SameSite=Lax + Origin check (no CSRF
  token); sliding 7-day session; email confirmation does not block use of the app.
- Data decisions: `AuditLog`, `SubscriptionPlan`, `UserSubscription` and `VrOutput` were kept;
  `EditorSession` and `UserAsset` were dropped. `AuditLog` is unused so far. F7 step 4 may use it
  for security events (login, password reset, account delete).
- Migration `20261115120000_auth_roles_tokens` is applied to the test branch ONLY. Run it on main
  only via `npm run db:deploy` after my explicit yes in chat. After it is deployed, the first admin
  needs `npm run user:role -- <email> admin`, otherwise nobody can open System Status.
- Production now refuses to start without `MAIL_DRIVER=resend`, `RESEND_API_KEY`, a real
  `MAIL_FROM` and `APP_URL`. `COOKIE_SAME_SITE=lax` needs the app and API on the same site.
- Open item from F6: I still have to check git history for a committed real `.env` (you can't run
  git). Remind me if I haven't said it's done. Also the weak local `JWT_SECRET`.
- Known gap (in docs/05): an unconfirmed local account can be linked by a later Google sign-in for
  the same address.

## Working notes

- My server dev server locks the Prisma query-engine DLL, so `prisma generate` can fail and the
  generated client can go stale silently. After a schema change, compare `node_modules/.prisma`
  with `prisma/schema.prisma`, and ask me to stop the dev server if needed.
- Migrations: generate with `prisma migrate diff --from-migrations prisma/migrations
  --to-schema-datamodel prisma/schema.prisma --shadow-database-url <test-branch DIRECT url with
  schema=migration_check> --script`. Apply to the test branch with `prisma migrate deploy` using
  the direct URL, then run `npm run db:check-migrations`.
- Don't run server integration tests and Playwright e2e at the same time: they share the test DB.
- `client/src/App.test.tsx` can time out once in the full run but passes alone; re-run before
  treating it as real.
- Bash heredocs often fail in this shell, and python `str.replace` edits can silently not match
  (verify them). Create files with the Write tool and edit with the Edit tool.
- Full server `npm run check` takes about 4 minutes and the full e2e suite about 4 minutes
  (25 journeys). Run them in the background.
- Definition of done (plan §4): server `npm run check` (includes the contracts check),
  `db:check-migrations` when the schema changed, client `npm run check`, `npm run build` and
  `npm run e2e`, all green and reported with numbers. Update docs/05, `.env.example` and the
  plan's Progress table. End with a report (what changed, what was verified and what wasn't, the
  list of files to commit, decisions needed), then stop.
- Never run any git command (not even status or diff). Ask me at every ASK USER point in the plan:
  hosted Redis for the rate-limit store (recommend Upstash; memory stays the default for
  dev/tests) and the error-tracking service (recommend Sentry).

## F7 reminder (from the plan)

1. Optional Redis store for `express-rate-limit` (`rate-limit-redis`), chosen by env.
2. Error tracking in client and server, tagged with `X-Request-Id`, PII scrubbed, source maps in CI.
3. AI-service reachability on the System Status page only (not `/ready`).
4. Optional audit trail using `AuditLog` for security events.
