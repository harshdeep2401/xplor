# Continue P7: public launch (live handoff)

If a chat runs out of context, the next one starts here. Read `CLAUDE.md`, then
`docs/plans/product-plan.md` §P7, then this file. The step-by-step deployment guide for the user is
**`docs/guides/deploy-render.md`**.

**State (2026-12-05): deployed at `https://xplor-w7k1.onrender.com`** (sign-up, email log-in and
Google sign-in work). Plan import: Funnel failed from Render, switched to a private tailnet link
(below); waiting for the user's Tailscale steps (`deploy-render.md` §1a) and a push. Quotas (P7.2), onboarding,
sharing, legal pages and monitoring (P7.3+) not started. Order fixed by the user: P6, P8, then P7.

## Answers (user, 2026-12-05)

- **No money for a domain.** So: one Render web service (free plan, Singapore next to Neon
  `ap-southeast-1`) serves the API **and** the built client from one origin (`*.onrender.com`).
  That keeps the cookie `SameSite=Lax` (separate free hosts would force `None`).
- **AI service through Tailscale** (fixed `*.ts.net` address, free), not Cloudflare: a named
  tunnel needs a domain, a quick tunnel changes address on every restart. First Funnel (public);
  **switched to a private tailnet link** (user's choice, option 1, 2026-12-05) after Render could
  not connect to Funnel's relays. The user signed up with a
  personal account (the first try joined the university's tailnet: avoid).
- **Security first** is the user's main concern; reported honestly in the chat of 2026-12-05.
- **All keys rotated by the user on 2026-12-05:** Neon (main + test), JWT, `FASTAPI_SECRET`, R2,
  Gemini, Resend; Firebase moved to the user's **own** project (the old one was a friend's; the friend
  must delete the old leaked key). Sketchfab token not rotated (the user's choice: never used by the
  deployed site).
- **Email:** no domain, so `MAIL_FROM=XPLOR <onboarding@resend.dev>`: Resend delivers only to the
  account owner. Sign-up still works (confirmation doesn't block use); password reset for other users
  doesn't until there is a domain or another provider. **ASK USER** later.

## What was built (P7.1)

- `server/services/webApp.ts`: `clientApp(dir)` (static files, `index.html` for the app's pages,
  `assets/` cached a year, `index.html` `no-cache`; `/api`, `/uploads`, `/static`, `/live`, `/ready`
  stay the server's) and `cspDirectives` (helmet CSP). `CLIENT_DIR` and `CATALOG_PUBLIC_URL` in
  `config/env.ts`. Opener policy `same-origin-allow-popups` for the Google popup.
- Client: `resolveServerUrl` works with a relative `VITE_API_URL` (`/api`); Google sign-in is optional
  (`googleSignInEnabled`: no button without the `VITE_FIREBASE_` settings).
- `render.yaml` (Blueprint; secrets `sync: false`), `docs/guides/deploy-render.md`,
  `docs/guides/ai-hosting.md` points to the guide.
- **Private tailnet link (2026-12-05):** `server/scripts/render-tailscale-install.sh` (build: pinned
  Tailscale 1.106.4, SHA-256 checked, into `server/.tailscale`), `server/scripts/render-start.sh`
  (start: `tailscaled --tun=userspace-networking --state=mem:` with an HTTP proxy on
  `localhost:1055`, `tailscale up` with `TS_AUTHKEY` = OAuth client secret, ephemeral,
  `tag:xplor-render`; then `AI_SERVICE_PROXY_URL` is set and the server starts; logs a `/health`
  check through the tailnet). `services/aiTransport.ts` `aiFetch`: AI calls only through the proxy
  (undici `ProxyAgent`, `undici` 7.29.1 = Node 24's own). The PC: `tailscale serve --bg 8000`
  (tailnet only), `start-host.ps1` turns Funnel off. Policy: the tag reaches only the PC on
  tcp:443, no `funnel` attribute (§1a).
- **Back after a power cut** (user's question 2026-12-05): `Ai-service/scripts/start-host.ps1` (uvicorn
  on 127.0.0.1:8000, docs off, re-applies `tailscale funnel --bg`, restarts the service 10 s after it
  stops, UTF-8 log in `Ai-service/logs/` readable while running) and `install-autostart.ps1` (admin,
  once: scheduled task "XPLOR AI service" at startup + 30 s, S4U = no one logged in, no stored
  password). Plus, by the user: BIOS "Restore on AC Power Loss" = Power On, Tailscale "Run
  unattended". Measured on port 8001: health 200 on cuda, log readable while running, back after a
  killed process. Not yet measured: the scheduled task itself (S4U + GPU + uv's profile) and a real
  reboot without logging in.
- `db:deploy` is **not** a build step: main has every migration; run it by hand (direct host, user's
  yes) after a schema change.

## Findings

- **Funnel unreachable from Render (2026-12-05):** `ConnectTimeoutError` to `176.58.90.145:443`
  (all 3 attempts), and the same relays time out from the PC's network. Checks "from outside" with
  the WebFetch tool were wrong: **WebFetch runs on this PC**, so it resolved the name through
  MagicDNS (tailnet) and got 200. Test public reachability from another network, never from here.
- **Not yet measured:** the userspace HTTP proxy resolving the MagicDNS name
  (`*.ts.net` → 100.x) on Render; the start script logs the `/health` result to show it.

- **CSP measured in a real browser** (Chrome via Playwright, the built client served by the server
  on the test DB, catalog from R2): 3D editor, furniture added from suggestions (6 pieces, 29 files
  from R2), 2D editor, dashboard, Google popup → no violations, no console errors.
  - The Basis (KTX2) transcoder uses embind → `new Function()`: needs `'unsafe-eval'` (without it every
    compressed texture fails, an uncaught `EvalError` in its worker). Draco/meshopt need only
    `'wasm-unsafe-eval'` + `worker-src blob:`.
  - Zod 4 probes `Function('')` once (caught; with `'unsafe-eval'` allowed it no longer reports).
- **R2 CORS** only allows `http://localhost:5173`: the deployed address must be added on both
  buckets, or every model is refused (measured on `localhost:5002`).
- **Git Bash rewrites `/api`** in env values to `C:/Program Files/Git/api` (MSYS path conversion):
  build the client locally from PowerShell (or `MSYS_NO_PATHCONV=1`). Render (Linux) is unaffected.
- **Stale dev servers** fooled a Google sign-in check: `.env` changes need both `npm run dev` restarted
  (an old process kept port 5001).

## Open / next

- After the first deploy: check `TRUST_PROXY=1` gives each user's IP (rate limits) on Render, memory
  use on the 512 MB free plan, and a detection through the tailnet end to end.
- P7.2 quotas (numbers: **ASK USER**), P7.3 onboarding, P7.4 sharing link, P7.5 legal pages,
  P7.6 uptime check on `/ready` + Neon restore confirmed.
