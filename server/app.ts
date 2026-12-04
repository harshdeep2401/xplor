// The Express app: middleware, routes and error handling, but no port and no
// database connection. server.ts starts it for real; tests drive it in-process
// (supertest), so every route is exercised exactly as the client calls it.
import express from 'express'
import type { Request, Response } from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import path from 'path'
import { env } from './config/env'
import { prisma } from './config/db'
import { logger } from './config/logger'
import authRoutes from './routes/authRoutes'
import projectRoutes from './routes/projectRoutes'
import jobRoutes from './routes/jobRoutes'
import systemRoutes from './routes/systemRoutes'
import assetRoutes from './routes/assetRoutes'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { requestLogger } from './middleware/requestLogger'
import { apiLimiter, originCheck, securityHeaders } from './middleware/security'
import { localUploadsHandler } from './services/storage'
import { clientApp } from './services/webApp'

export function createApp() {
  const app = express()
  // Behind a proxy (TRUST_PROXY > 0), req.ip is the user's address from
  // X-Forwarded-For, not the proxy's: rate limits depend on it.
  app.set('trust proxy', env.TRUST_PROXY)

  // Request ids + one log line per request, then security headers.
  app.use(requestLogger(logger))
  app.use(securityHeaders)

  // Allow-list from CORS_ORIGINS (config/env.ts; local dev origins by default).
  // No wildcard in production — set CORS_ORIGINS on the host.
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true, exposedHeaders: ['X-Request-Id'] }))
  // Scenes travel as JSON (save, suggestions); 2 MB fits a heavily furnished
  // plan many times over. File uploads have their own limits (multer).
  app.use(express.json({ limit: '2mb' }))
  // The session is an httpOnly cookie; requests that change data must come from
  // an allowed origin (CSRF).
  app.use(cookieParser())
  app.use('/api', originCheck)

  // Local-disk uploads are private: served only to links signed by the API
  // (/uploads/<key>?exp=&sig=). With R2 the bucket serves its own presigned links.
  if (env.STORAGE_DRIVER === 'local') app.use('/uploads', localUploadsHandler)

  // Files that ship with the app, e.g. the furniture catalog's models and
  // thumbnails at /static/furniture/<file> (listed by GET /api/assets).
  app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '7d' }))

  // The built client (CLIENT_DIR): its files, and index.html for the app's
  // pages, so app and API share one origin. Without it, / just says hello.
  if (env.CLIENT_DIR) {
    app.use(clientApp(env.CLIENT_DIR))
  } else {
    app.get('/', (_req: Request, res: Response) => {
      res.send('XPLOR API Running')
    })
  }

  // Liveness — the process is up and accepting requests.
  app.get('/live', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' })
  })

  // Readiness — can we actually reach the database?
  app.get('/ready', async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      res.status(200).json({ status: 'ready' })
    } catch {
      res.status(503).json({ status: 'not ready' })
    }
  })

  app.use('/api', apiLimiter)
  app.use('/api/auth', authRoutes)
  app.use('/api/projects', projectRoutes)
  app.use('/api/jobs', jobRoutes)
  app.use('/api/system', systemRoutes)
  app.use('/api/assets', assetRoutes)

  // Unmatched routes → 404, then every error → one JSON shape
  // ({ message, code, details? }; middleware/errorHandler.ts).
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
