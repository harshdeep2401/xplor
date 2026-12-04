// Entry point: validate the configuration, connect to the database and listen.
// The app itself (routes, middleware) is built in app.ts.
//
// Error tracking first (instrument.ts), which loads and validates the
// configuration: a bad .env stops the server here, with a message naming the
// variable, before anything else starts.
import './instrument'
import { env } from './config/env'
import { logger } from './config/logger'
import { connectDB } from './config/db'
import { createApp } from './app'
import { startJobWorker } from './services/jobs/worker'
import { flushErrorTracking } from './services/errorTracking'
import { closeRateLimitStore } from './services/rateLimitStore'
import { purgeAuditLog } from './services/audit'
import { getAssistantModels, keepLocalModelWarm } from './services/assistant'

if (env.JWT_SECRET.length < 32) {
  logger.warn('JWT_SECRET is shorter than 32 characters; production will refuse to start.')
}

void connectDB()

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, `Server running on port ${env.PORT}`)
})

// Floor-plan detection and other slow work runs here, in the background
// (services/jobs). Started here and not in app.ts so tests control it.
const worker = env.JOB_WORKER === 'on' ? startJobWorker() : null

// The audit trail keeps AUDIT_RETENTION_DAYS of events: trim it now and daily.
const purgeAudit = () =>
  purgeAuditLog()
    .then((count) => {
      if (count > 0) logger.info({ count }, 'Old audit log entries deleted')
    })
    .catch((err: unknown) => logger.warn({ err }, 'Could not trim the audit log'))
void purgeAudit()
setInterval(() => void purgeAudit(), 24 * 3600 * 1000).unref()

// The AI editor's last-resort model on the GPU PC (P8.4): loaded now and kept
// loaded, so it answers in time when the hosted models are not available.
keepLocalModelWarm(getAssistantModels(), (err) =>
  logger.warn({ err: err.message.slice(0, 200) }, 'Could not warm up the local assistant model'),
)

// Stop taking requests and let the job in flight finish its attempt.
const shutdown = (signal: string) => {
  logger.info({ signal }, 'Shutting down')
  server.close()
  void (worker?.stop() ?? Promise.resolve())
    .then(() => Promise.all([closeRateLimitStore(), flushErrorTracking()]))
    .finally(() => process.exit(0))
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

// Crashes that escape every handler: log them before the process goes down.
// Error tracking has its own handlers for these (they report them); give it a
// moment to send before exiting.
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection')
})
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception; shutting down')
  void flushErrorTracking().finally(() => process.exit(1))
})
