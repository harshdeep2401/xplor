# Deploying XPLOR: Render + a private Tailscale link (P7)

No custom domain needed and $0/month. One Render web service serves the API **and** the built
client from one address (`https://xplor-xxxx.onrender.com`), so the session cookie stays
`SameSite=Lax`. The AI service (floor-plan detection) stays on the GPU PC and is reached
**privately through your tailnet**: the Render server joins it (Tailscale in userspace mode) and
the PC shares the service with `tailscale serve`, which only your tailnet can reach. The PC is
never on the public internet. Everything else runs in the cloud: Neon (database), R2 (files +
catalog), Gemini (AI editor), Resend (email).

```
Browser ──► Render: Express (API + client/dist)  ──► Neon (main branch)
                    │                             ──► R2 (private uploads, public catalog)
                    │                             ──► Gemini API
                    └──► tailnet (private) ──► https://<pc>.<tailnet>.ts.net
                                               ──► GPU PC: FastAPI + model (127.0.0.1:8000)
```

**Why not Funnel (public `*.ts.net`)?** Tried first (2026-12-05): Render (Singapore) could not
even connect to Funnel's public relays (`Connect Timeout`), and they timed out from the PC's
network too. Funnel is also public: anyone can knock on the PC. Through the tailnet the PC is
private and Render reaches it through Tailscale's relays (DERP), which work from both sides.

**When the PC is off**, only plan import fails: the detection job is retried twice (5 s, 10 s), then
fails with `RETRIES_EXHAUSTED` and the user can try again later. Everything else keeps working.

## 0. Before the first deploy

- Every key rotated (`CLAUDE.md`, "rotate EVERY key"). Never paste a secret into a chat or a file in git.
- Code pushed to GitHub `main` (Render builds what is on GitHub, never your PC's files).

## 1. The AI service on the GPU PC

1. `Ai-service/.env`: the new `FASTAPI_SECRET` (identical to the server's). The start script below
   turns the API docs off whatever `.env` says.
2. Tailscale (personal account, **not** a university/work tailnet): admin console
   (login.tailscale.com/admin) → **DNS** → MagicDNS on, **HTTPS Certificates** enabled.
3. Share the service **on the tailnet only** (the start script in §1b does this at every start,
   and turns any public Funnel off):
   ```
   tailscale funnel reset
   tailscale serve --bg 8000
   tailscale serve status
   ```
   `serve status` shows `https://<pc-name>.<tailnet>.ts.net (tailnet only)`. The address stays the
   same across restarts.
4. The server's `FASTAPI_WEBHOOK_URL` is that address + `/process-floor-plan`.
5. Start the AI service: **§1b** (automatic, recommended), or by hand for a quick try:
   ```
   cd Ai-service
   .\scripts\start-host.ps1
   ```
   It listens on `127.0.0.1:8000` only (Tailscale is the one way in), restarts the service if it
   stops, and logs to `Ai-service\logs\host-<date>.log`. `http://127.0.0.1:8000/health` should
   answer 200 with `"device":"cuda"`.

`FASTAPI_SECRET` is still checked on every call: a second lock behind the tailnet.

## 1a. Let the Render server into the tailnet (once)

The Render server joins the tailnet as a **tagged** device (`tag:xplor-render`) that may reach
**only the AI PC on port 443**: nothing else on your tailnet (phone, other PCs).

1. **Access rule.** Admin console → **Access controls** → the policy file (JSON editor). Replace
   the whole file with the following (`100.126.22.35` is the PC's tailnet address: check yours
   with `tailscale ip -4`), then **Save**:
   ```json
   {
     "tagOwners": {
       "tag:xplor-render": ["autogroup:admin"]
     },
     "hosts": {
       "xplor-ai-pc": "100.126.22.35"
     },
     "grants": [
       { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
       { "src": ["tag:xplor-render"], "dst": ["xplor-ai-pc"], "ip": ["tcp:443"] }
     ],
     "ssh": [
       {
         "action": "check",
         "src": ["autogroup:member"],
         "dst": ["autogroup:self"],
         "users": ["autogroup:nonroot", "root"]
       }
     ]
   }
   ```
   Your own devices (members) still reach each other as before. Funnel is no longer allowed (no
   `funnel` attribute): nothing on the PC can be made public by mistake.
2. **The key.** Admin console → **Settings** → **Trust credentials** → **+ Credential** → **OAuth**
   → scope **Keys → Auth Keys: Write**, tag **`tag:xplor-render`** → **Generate credential**. Copy the
   **client secret** (`tskey-client-…`) right away: it is shown only once. Unlike an auth key
   (90 days at most), it doesn't expire.
3. Render → the service → **Environment** → add **`TS_AUTHKEY`** = that secret → **Save**.

At every start, `server/scripts/render-start.sh` joins the tailnet as `xplor-render` (an
ephemeral device: removed by itself when the server stops) and then starts the server. The log
shows `[render-start] tailnet joined as 100.x.y.z` and `AI service health through the tailnet:
HTTP 200`.

## 1b. Come back by itself after a power cut (once)

Three layers; all three are needed.

1. **The PC turns itself on.** Restart → enter the BIOS/UEFI (usually **Del** or **F2** while it
   starts) → look under Power / Advanced / ACPI for **"Restore on AC Power Loss"** (also "AC Back",
   "After Power Failure", "AC Recovery") → **Power On** → save and exit (**F10**). Without it the PC
   stays off until someone presses the button.
2. **Tailscale runs with no one logged in.** PowerShell as Administrator:
   `& 'C:\Program Files\Tailscale\tailscale.exe' set --unattended` (or tray icon → Settings →
   **Run unattended**). By default Windows Tailscale disconnects when nobody is logged in.
3. **The AI service starts at boot.** PowerShell **as Administrator** (Start → type PowerShell →
   right-click → Run as administrator):
   ```
   cd C:\xplor\Ai-service
   .\scripts\install-autostart.ps1
   ```
   It creates the scheduled task **"XPLOR AI service"**: runs `start-host.ps1` 30 s after every
   startup, as your user, whether you are logged in or not, without storing your password. It
   starts it at once too. Don't also run `start-host.ps1` or `uvicorn` by hand (port 8000 would be
   taken). Remove it with `.\scripts\install-autostart.ps1 -Remove`; stop it for now with
   `Stop-ScheduledTask -TaskName 'XPLOR AI service'`.

**Test it once:** restart the PC and **don't log in**. After ~2 minutes, upload a floor plan on
the live site (or open `https://<pc-name>.<tailnet>.ts.net/health` on a phone that has the
Tailscale app, signed in to your tailnet): `{"status":"ok", ... "device":"cuda"}`.

Covered this way: power cuts, Windows Update restarts, crashes of the service (back in ~10 s).
Not covered: no internet at the PC, or the PC off for long. Then plan import fails cleanly and the
rest of the site works.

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
| `FASTAPI_WEBHOOK_URL` | `https://<pc-name>.<tailnet>.ts.net/process-floor-plan` (tailnet-only address) |
| `TS_AUTHKEY` | The Tailscale OAuth client secret (§1a) |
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
| Plan import always fails | Render log: `tailnet joined` and `health through the tailnet: HTTP 200`? `000` = no connection: PC on, `tailscale serve status`, the access rule (§1a). `could not join` = `TS_AUTHKEY` wrong, or the tag not in the policy. 401 = `FASTAPI_SECRET` differs |
| Password-reset email never arrives | Expected with `onboarding@resend.dev` for anyone but you: needs a verified domain |
