import express from 'express'
import {
  registerUser,
  googleLogin,
  loginUser,
  logoutUser,
  getMe,
} from '../controllers/authController'
import {
  deleteMyAccount,
  forgotPassword,
  resendVerification,
  resetPassword,
  verifyEmail,
} from '../controllers/accountController'
import { protect } from '../middleware/authMiddleware'
import { validate } from '../middleware/validate'
import { authLimiter, emailLimiter } from '../middleware/security'
import {
  deleteAccountBody,
  forgotPasswordBody,
  googleLoginBody,
  loginBody,
  registerBody,
  resetPasswordBody,
  verifyEmailBody,
} from '../schemas/auth'

const router = express.Router()

// Failed attempts are rate limited (wrong passwords, taken emails, bad links...).
router.use(authLimiter)

router.post('/register', validate({ body: registerBody }), registerUser)
router.post('/login', validate({ body: loginBody }), loginUser)
router.post('/google-login', validate({ body: googleLoginBody }), googleLogin)
router.post('/logout', logoutUser)
router.get('/me', protect, getMe)

// Email flows: every request counts against emailLimiter, since each can send mail.
router.post(
  '/forgot-password',
  emailLimiter,
  validate({ body: forgotPasswordBody }),
  forgotPassword,
)
router.post('/reset-password', validate({ body: resetPasswordBody }), resetPassword)
router.post('/send-verification', protect, emailLimiter, resendVerification)
router.post('/verify-email', validate({ body: verifyEmailBody }), verifyEmail)

router.delete('/account', protect, validate({ body: deleteAccountBody }), deleteMyAccount)

export default router
