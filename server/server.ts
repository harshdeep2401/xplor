// Entry point: validate the configuration, connect to the database and listen.
// The app itself (routes, middleware) is built in app.ts.
//
// Load and validate the configuration FIRST: a bad .env stops the server here,
// with a message naming the variable, before anything else starts.
import { env } from './config/env'
import { logger } from './config/logger'
import { connectDB } from './config/db'
import { createApp } from './app'
import { startJobWorker } from './services/jobs/worker'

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

// Stop taking requests and let the job in flight finish its attempt.
const shutdown = (signal: string) => {
  logger.info({ signal }, 'Shutting down')
  server.close()
  void (worker?.stop() ?? Promise.resolve()).finally(() => process.exit(0))
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

// Crashes that escape every handler: log them before the process goes down.
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection')
})
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception; shutting down')
  process.exit(1)
})
