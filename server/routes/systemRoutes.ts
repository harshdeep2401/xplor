import express from 'express'
import { getSystemStatus } from '../controllers/systemController'
import { protect, requireAdmin } from '../middleware/authMiddleware'

const router = express.Router()

// Hostname, platform, AI service details: administrators only.
router.use(protect, requireAdmin)

router.get('/status', getSystemStatus)

export default router
