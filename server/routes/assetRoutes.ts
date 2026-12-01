import express from 'express'
import { listAssets, listCredits } from '../controllers/assetController'
import { protect } from '../middleware/authMiddleware'

const router = express.Router()

// Public: the attributions page is open to everyone.
router.get('/credits', listCredits)

router.use(protect)

router.get('/', listAssets)

export default router
