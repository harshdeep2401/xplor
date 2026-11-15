// Augment Express's Request with the `user` attached by the `protect`
// middleware after it verifies the session cookie.
import 'express'

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string
        name: string
        email: string
        profileImage?: string | null
        role: 'user' | 'admin'
      }
      // The session token behind this request (set by `protect`).
      session?: { id: string; expiresAt: Date }
    }
  }
}

export {}
