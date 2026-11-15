// Shared axios instance for all authenticated API calls.
//   - baseURL comes from config (never hardcode hosts)
//   - the session is an httpOnly cookie, sent because of `withCredentials`
//     (the API answers with a CORS allow-list that permits credentials)
//   - the response interceptor clears the stored user and bounces to /login on
//     401, so an expired or revoked session can't leave the UI in a broken state.
import axios from 'axios'
import type { AxiosError } from 'axios'
import { clearSession } from './session'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      clearSession()
      if (window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }
    return Promise.reject(error)
  },
)

export default apiClient
