// Loaded first by server.ts, before Express or anything else: error tracking
// (services/errorTracking) has to start before the code whose errors it
// catches. Does nothing unless SENTRY_DSN is set.
import { logger } from './config/logger'
import { initErrorTracking } from './services/errorTracking'

if (initErrorTracking()) logger.info('Error tracking is on (Sentry)')
