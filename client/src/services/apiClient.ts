// Shared axios instance for all authenticated API calls.
//   - baseURL comes from config (never hardcode hosts)
//   - the session is an httpOnly cookie, sent because of `withCredentials`
//     (the API answers with a CORS allow-list that permits credentials)
//   - the response interceptor clears the stored user and bounces to /login on
//     401, so an expired or revoked session can't leave the UI in a broken state.
//   - failed calls are kept as error-reporting breadcrumbs with the server's
//     X-Request-Id, so a crash report shows which request failed before it.
import axios from 'axios'
import type { AxiosError } from 'axios'
import { clearSession, isSigningOut } from './session'
import { noteApiFailure } from './errorReporting'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const requestId: unknown = error.response?.headers['x-request-id']
    noteApiFailure({
      method: error.config?.method,
      url: error.config?.url,
      status: error.response?.status,
      requestId: typeof requestId === 'string' ? requestId : undefined,
    })
    if (error.response?.status === 401) {
      clearSession()
      // During a logout the page navigates itself once the server has answered.
      if (!isSigningOut() && window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }
    return Promise.reject(error)
  },
)

export default apiClient
