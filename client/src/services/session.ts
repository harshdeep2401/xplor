// What the browser remembers about who is signed in. The session itself is an
// httpOnly cookie set by the API: page scripts can't read it, so there is no
// token here. What is kept is only the user's public details (name, role...),
// which draw the screen and tell the route guards that a sign-in happened.
// If the cookie has expired or been revoked, the first API call answers 401
// and apiClient clears this and goes to /login.

const USER_KEY = 'user'

export interface SessionUser {
  id: string
  name?: string
  email?: string
  profileImage?: string | null
  role?: 'user' | 'admin'
  emailVerified?: boolean
}

export function setSession(user: SessionUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function getUser(): SessionUser | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    const user: unknown = JSON.parse(raw)
    return typeof user === 'object' && user !== null && typeof (user as SessionUser).id === 'string'
      ? (user as SessionUser)
      : null
  } catch {
    return null
  }
}

export function clearSession(): void {
  localStorage.removeItem(USER_KEY)
}

// True when someone signed in on this browser and hasn't signed out since.
export function isAuthenticated(): boolean {
  return getUser() !== null
}
