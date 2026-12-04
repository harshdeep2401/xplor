# Deploying XPLOR: Render + Tailscale Funnel (P7)

No custom domain needed and $0/month. One Render web service serves the API **and** the built
client from one address (`https://xplor-xxxx.onrender.com`), so the session cookie stays
`SameSite=Lax`. The AI service (floor-plan detection) stays on the GPU PC and is reached through
Tailscale Funnel. Everything else runs in the cloud: Neon (database), R2 (files + catalog),
Gemini (AI editor), Resend (email).

```
Browser ──► Render: Express (API + client/dist)  ──► Neon (main branch)
                    │                             ──► R2 (private uploads, public catalog)
                    │                             ──► Gemini API
                    └──► https://<pc>.<tailnet>.ts.net ──► GPU PC: FastAPI + model (port 8000)
```

**When the PC is off**, only plan import fails: the detection job is retried twice (5 s, 10 s), then
fails with `RETRIES_EXHAUSTED` and the user can try again later. Everything else keeps working.

## 0. Before the first deploy

- Every key rotated (`CLAUDE.md`, "rotate EVERY key"). Never paste a secret into a chat or a file in git.
- Code pushed to GitHub `main` (Render builds what is on GitHub, never your PC's files).

## 1. The AI service on the GPU PC

1. `Ai-service/.env`: the new `FASTAPI_SECRET` (identical to the server's), `ENABLE_DOCS=false`
   (the API docs must not be public).
2. Start it, listening on this PC only:
   ```
   cd Ai-service
   uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
   `http://127.0.0.1:8000/health` should answer 200.
3. Tailscale (personal account, **not** a university/work tailnet): admin console
   (login.tailscale.com/admin) → **DNS** → MagicDNS on, **HTTPS Certificates** enabled. Then:
   ```
   tailscale funnel --bg 8000
   tailscale funnel status
   ```
   The first time, the command may print a link to allow Funnel: open it and approve. `status` shows
   the public address, `https://<pc-name>.<tailnet>.ts.net`. It stays the same across restarts.
4. The server's `FASTAPI_WEBHOOK_URL` is that address + `/process-floor-plan`.
5. To stop exposing the PC: `tailscale funnel reset` (check with `tailscale funnel status`).

The address is public: `FASTAPI_SECRET` is the lock. Keep it long (32+ random characters) and never
commit it.

## 2. Create the Render service (Blueprint)

1. Render dashboard → **New +** → **Blueprint** → pick the XPLOR repository → Render reads
   `render.yaml` and asks for every `sync: false` value:

| Variable | Value |
|---|---|
| `APP_URL`, `CORS_ORIGINS` | Not known yet: enter `https://example.com` for now (step 3 fixes it) |
| `DATABASE_URL` | Neon → **Connect** → branch **main**, **Connection pooling OFF** (host without `-pooler`) |
| `JWT_SECRET` | The new one (32+ characters) |
| `MAIL_FROM` | `XPLOR <onboarding@resend.dev>` (no domain: Resend then delivers only to your own address) |
| `RESEND_API_KEY` | The new Resend key |
| `FASTAPI_WEBHOOK_URL` | `https://<pc-name>.<tailnet>.ts.net/process-floor-plan` |
| `FASTAPI_SECRET` | Same as `Ai-service/.env` |
| `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | The new R2 token; the **private** uploads bucket |
| `CATALOG_PUBLIC_URL` | The public catalog bucket's `https://pub-….r2.dev` address (as in `server/.env`) |
| `LLM_API_KEY` | The new Gemini key |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | As in `server/.env`. Paste the private key **without** the surrounding double quotes, `\n` escapes included |
| `VITE_FIREBASE_*` (6) | As in `client/.env` |

2. **Apply**. The first build takes ~5–10 minutes. Render shows the address,
   `https://xplor-xxxx.onrender.com`.

The database already has every migration (`npm run db:deploy` is not part of the build). After a
change to `prisma/schema.prisma`, run it by hand against main's direct host, with the user's yes.

## 3. After the first deploy: tell everything the address

1. Render → the service → **Environment**: set `APP_URL` and `CORS_ORIGINS` to
   `https://xplor-xxxx.onrender.com` (no trailing slash) → **Save** (it redeploys).
2. **R2 CORS** (Cloudflare → R2 → each bucket → Settings → CORS policy): add the address to
   `AllowedOrigins` on **both** buckets (catalog and uploads), methods `GET` (and `HEAD`). Without it
   every 3D model and texture is refused by the browser.
3. **Firebase** → Authentication → Settings → **Authorized domains** → add `xplor-xxxx.onrender.com`.

## 4. Check it works

- `https://xplor-xxxx.onrender.com/ready` → `{"status":"ready"}`.
- Sign up with a new email, open a plan in 3D, add furniture (models load), try the assistant.
- Upload a floor plan with the PC on (detection runs) and once with it off (fails cleanly).
- Google sign-in.
- Browser console (F12): no red "Content Security Policy" or CORS errors.

## Good to know

- **Free plan sleeps** after 15 minutes without visits; the next visit waits ~30–60 s while it
  starts. Before a demo, open the site a minute early.
- **Deploys:** every push to `main` builds and deploys automatically (`autoDeploy`).
- **Logs:** Render → the service → **Logs** (JSON lines, with request ids; no secrets or emails).
- **Security headers:** the page's Content Security Policy is in `server/services/webApp.ts`. A new
  external host (another CDN, an analytics tool...) must be added there, or the browser refuses it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Deploy fails with `Invalid server configuration` | The log names the variable: set it in Render → Environment |
| Sign-up/log-in says the request is refused (403) | `CORS_ORIGINS` must be exactly the Render address |
| 3D models missing, console shows CORS errors | R2 CORS rule (step 3.2) |
| Google sign-in: `auth/unauthorized-domain` | Firebase authorized domains (step 3.3) |
| Plan import always fails | PC on? `tailscale funnel status`, `http://127.0.0.1:8000/health`, same `FASTAPI_SECRET` on both sides |
| Password-reset email never arrives | Expected with `onboarding@resend.dev` for anyone but you: needs a verified domain |
