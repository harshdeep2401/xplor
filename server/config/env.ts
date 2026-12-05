// The server's configuration, read once from the environment and validated.
// Every variable the server uses is declared here, so a missing or malformed
// value stops the server at start-up with a clear message, instead of failing
// later on the first request that needs it. Import `env` rather than reading
// process.env anywhere else.
import 'dotenv/config'
import path from 'path'
import { z } from 'zod'

const DEV_ORIGINS =
  'http://localhost:3000,http://localhost:5173,http://localhost:5174,http://localhost:5175'

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5001),
    // Comma-separated allow-list of frontend origins.
    CORS_ORIGINS: z
      .string()
      .default(DEV_ORIGINS)
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),

    // How much the server logs: fatal, error, warn, info, debug, trace or
    // silent. Default: info (silent while testing).
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    // How many reverse proxies sit in front of the server (a load balancer, the
    // Cloudflare tunnel...). Needed so rate limits see each user's real IP and
    // not the proxy's. 0 = the server is reached directly.
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    // Rate limiting (middleware/security.ts). "off" only for tests and load tests.
    RATE_LIMIT: z.enum(['on', 'off']).default('on'),
    // Where the counts live: "memory" = in this process (development, tests, a
    // single server), "redis" = shared by every server process (REDIS_URL).
    // Any Redis works (redis:// or rediss:// for TLS).
    RATE_LIMIT_STORE: z.enum(['memory', 'redis']).default('memory'),
    REDIS_URL: z
      .string()
      .regex(/^rediss?:\/\//, 'must start with redis:// or rediss://')
      .optional(),

    // Error tracking (Sentry). Off unless SENTRY_DSN is set. Events carry the
    // request id and a user id, never emails, cookies or request bodies
    // (services/errorTracking).
    SENTRY_DSN: z.url().optional(),
    // Default: NODE_ENV.
    SENTRY_ENVIRONMENT: z.string().optional(),
    // The deployed version (a git SHA, say), to tell releases apart.
    SENTRY_RELEASE: z.string().optional(),

    // How long the audit trail (services/audit.ts) keeps its rows.
    AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),

    // The web app's address, used in the links emails carry (reset, verify).
    APP_URL: z.url().default('http://localhost:5173'),
    // The built client (client/dist) for the server to serve itself, so app and
    // API share one origin (one host, no custom domain). Relative paths are from
    // the server folder. Blank = API only (development: Vite serves the app).
    CLIENT_DIR: z
      .string()
      .optional()
      .transform((dir) => (dir ? path.resolve(__dirname, '..', dir) : undefined)),
    // The public furniture catalog's address (npm run catalog:publish). The page's
    // Content Security Policy lets the app load models and thumbnails from it.
    CATALOG_PUBLIC_URL: z.url().optional(),

    DATABASE_URL: z.string({ error: 'DATABASE_URL is required' }).min(1),
    JWT_SECRET: z.string({ error: 'JWT_SECRET is required' }).min(1),

    // The session cookie's SameSite. "lax" needs the app and the API on the same
    // site (app.example.com + api.example.com); "none" is for different sites and
    // makes the cookie Secure. Cross-site requests are refused either way
    // (middleware/security.ts: originCheck).
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    // Email (services/mailer): "log" prints it (development), "file" writes it
    // to MAIL_OUTBOX_DIR (end-to-end tests), "resend" sends it through Resend.
    MAIL_DRIVER: z.enum(['log', 'file', 'resend']).default('log'),
    MAIL_FROM: z.string().default('XPLOR <no-reply@localhost>'),
    MAIL_OUTBOX_DIR: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),

    // Google sign-in (Firebase Admin). Optional: without them Google sign-in is
    // switched off and everything else works.
    FIREBASE_PROJECT_ID: z.string().optional(),
    FIREBASE_CLIENT_EMAIL: z.string().optional(),
    // .env files can't hold real newlines, so the key comes with "\n" escapes.
    FIREBASE_PRIVATE_KEY: z
      .string()
      .optional()
      .transform((k) => k?.replace(/\\n/g, '\n')),

    // Where uploads live (services/storage): "local" = a folder on this machine
    // (development and tests), "r2" = a private Cloudflare R2 bucket.
    STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
    // The local driver's folder. Relative paths are from the server folder.
    UPLOAD_DIR: z
      .string()
      .default('uploads')
      .transform((dir) => path.resolve(__dirname, '..', dir)),
    // Cloudflare R2 (S3 API), required when STORAGE_DRIVER=r2.
    R2_ENDPOINT_URL: z.url().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET_NAME: z.string().optional(),
    // How long a signed file link stays valid (seconds). Files are private:
    // the API hands out signed links, which stop working after this.
    SIGNED_URL_TTL_S: z.coerce.number().int().min(60).max(604_800).default(3600),

    // How many most-recent GLB exports to keep per project.
    GLB_KEEP: z.coerce.number().int().min(1).default(2),

    // The AI service's full endpoint, path included.
    FASTAPI_WEBHOOK_URL: z.url().default('http://localhost:8000/process-floor-plan'),
    // Shared secret with the AI service. Optional in development (detection is
    // then unavailable); required in production.
    FASTAPI_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    // An HTTP proxy for the calls to the AI service only (everything else goes
    // out directly). On Render: tailscaled's proxy, so the AI service is
    // reached privately through the tailnet (scripts/render-start.sh).
    AI_SERVICE_PROXY_URL: z.url().optional(),

    // The background job worker (services/jobs), started by server.ts. "off" runs
    // an API-only process (jobs then wait for a worker elsewhere).
    JOB_WORKER: z.enum(['on', 'off']).default('on'),
    // How often an idle worker looks for work.
    JOB_POLL_MS: z.coerce.number().int().min(50).default(1000),

    // Which furniture recommender to use (services/recommender).
    RECOMMENDER: z.string().optional(),

    // The AI editor's model (services/assistant), any OpenAI-compatible
    // chat-completions server: Gemini's compatible endpoint, Ollama,
    // llama.cpp, vLLM... Off unless LLM_BASE_URL and LLM_MODEL are both set;
    // nothing is sent to a model they (or the LLM_FALLBACK_ ones) don't name.
    LLM_BASE_URL: z.url().optional(),
    LLM_MODEL: z.string().optional(),
    LLM_API_KEY: z.string().optional(),
    // How to ask for JSON: json_schema (most servers), json_object, or none.
    LLM_RESPONSE_FORMAT: z.enum(['json_schema', 'json_object', 'none']).default('json_schema'),
    // OpenAI's reasoning_effort for models that think first (none, low...).
    LLM_REASONING_EFFORT: z.string().optional(),
    // The most one assistant request may wait for the model, a repair included
    // (the API then says "not available right now").
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
    // A second model, asked only when the main one is not available (P8.2b).
    // Same address and key as the main model unless these two are set.
    LLM_FALLBACK_MODEL: z.string().optional(),
    LLM_FALLBACK_BASE_URL: z.url().optional(),
    LLM_FALLBACK_API_KEY: z.string().optional(),
    // The last resort (P8.4, the user's choice 2026-12-04): a model on the GPU
    // PC (Ollama), asked only when the main and fallback models are not
    // available or have used up their time. It keeps LLM_LOCAL_RESERVE_MS of
    // LLM_TIMEOUT_MS for itself. LLM_LOCAL_KEEP_ALIVE is sent as Ollama's
    // keep_alive (-1 = stay loaded); blank = not sent (other servers).
    LLM_LOCAL_BASE_URL: z.url().optional(),
    LLM_LOCAL_MODEL: z.string().optional(),
    LLM_LOCAL_API_KEY: z.string().optional(),
    LLM_LOCAL_KEEP_ALIVE: z.string().optional(),
    // Its own reasoning_effort ("none" = answer without thinking first: Qwen 3
    // and Gemma 4 take seconds longer when they think).
    LLM_LOCAL_REASONING_EFFORT: z.string().optional(),
    LLM_LOCAL_RESERVE_MS: z.coerce.number().int().positive().default(8000),
    // Answered assistant requests per user per hour (P8.2; real quotas in P7).
    ASSISTANT_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(50),
  })
  .superRefine((env, ctx) => {
    const demand = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message })
    }
    if (env.STORAGE_DRIVER === 'r2') {
      const needed = [
        'R2_ENDPOINT_URL',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET_NAME',
      ]
      for (const name of needed) {
        demand(Boolean(env[name as keyof typeof env]), name, 'is required when STORAGE_DRIVER=r2')
      }
    }
    if (env.RATE_LIMIT_STORE === 'redis') {
      demand(Boolean(env.REDIS_URL), 'REDIS_URL', 'is required when RATE_LIMIT_STORE=redis')
    }
    if (env.MAIL_DRIVER === 'file') {
      demand(Boolean(env.MAIL_OUTBOX_DIR), 'MAIL_OUTBOX_DIR', 'is required when MAIL_DRIVER=file')
    }
    if (env.MAIL_DRIVER === 'resend') {
      demand(Boolean(env.RESEND_API_KEY), 'RESEND_API_KEY', 'is required when MAIL_DRIVER=resend')
      demand(!env.MAIL_FROM.includes('localhost'), 'MAIL_FROM', 'must be a real sender address')
    }
    if (Boolean(env.LLM_BASE_URL) !== Boolean(env.LLM_MODEL)) {
      const missing = env.LLM_BASE_URL ? 'LLM_MODEL' : 'LLM_BASE_URL'
      demand(false, missing, 'is required when the other LLM_ setting is set')
    }
    const fallbackSet = Boolean(env.LLM_FALLBACK_BASE_URL || env.LLM_FALLBACK_API_KEY)
    if (fallbackSet && !env.LLM_FALLBACK_MODEL) {
      demand(false, 'LLM_FALLBACK_MODEL', 'is required when another LLM_FALLBACK_ setting is set')
    }
    if (env.LLM_FALLBACK_MODEL && !env.LLM_MODEL) {
      demand(false, 'LLM_MODEL', 'is required when LLM_FALLBACK_MODEL is set')
    }
    if (Boolean(env.LLM_LOCAL_BASE_URL) !== Boolean(env.LLM_LOCAL_MODEL)) {
      const missing = env.LLM_LOCAL_BASE_URL ? 'LLM_LOCAL_MODEL' : 'LLM_LOCAL_BASE_URL'
      demand(false, missing, 'is required when the other LLM_LOCAL_ setting is set')
    }
    if (env.LLM_LOCAL_MODEL) {
      demand(Boolean(env.LLM_MODEL), 'LLM_MODEL', 'is required when LLM_LOCAL_MODEL is set')
      demand(
        env.LLM_LOCAL_RESERVE_MS < env.LLM_TIMEOUT_MS,
        'LLM_LOCAL_RESERVE_MS',
        'must be less than LLM_TIMEOUT_MS',
      )
    }
    if (env.NODE_ENV !== 'production') return
    // Reset and verification links are secrets: never leave them in logs or files.
    demand(env.MAIL_DRIVER === 'resend', 'MAIL_DRIVER', 'must be resend in production')
    const longSecret = env.JWT_SECRET.length >= 32
    demand(longSecret, 'JWT_SECRET', 'must be at least 32 characters in production')
    demand(Boolean(env.FASTAPI_SECRET), 'FASTAPI_SECRET', 'is required in production')
    demand(!env.CORS_ORIGINS.includes('*'), 'CORS_ORIGINS', 'must not contain * in production')
    demand(env.RATE_LIMIT === 'on', 'RATE_LIMIT', 'must be on in production')
  })
  .transform((env) => ({
    ...env,
    LOG_LEVEL: env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info'),
    SENTRY_ENVIRONMENT: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
  }))

export type Env = z.infer<typeof schema>

// Parse a set of variables (process.env by default). Blank values count as
// unset, so `KEY=` in a .env file falls back to the default.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const present = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''))
  const result = schema.safeParse(present)
  if (!result.success) {
    throw new Error(`Invalid server configuration:\n${z.prettifyError(result.error)}`)
  }
  return result.data
}

export const env = loadEnv()
