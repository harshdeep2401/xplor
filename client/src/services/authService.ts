import axios from 'axios'
import { beginSignOut, type SessionUser } from './session'
import apiClient from './apiClient'

// Auth calls that happen while signed out (or whose 401 means "wrong password",
// not "session over") use their own client, without apiClient's
// sign-out-on-401 behaviour. Cookies still travel with them.
const publicClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
})

export interface AuthResponse {
  user: SessionUser
  message?: string
}

export interface RegisterData {
  name: string
  email: string
  countryCode: string
  phone: string
  password: string
}

export const googleLoginRequest = async (token: string): Promise<AuthResponse> => {
  const response = await publicClient.post<AuthResponse>('/auth/google-login', { token })
  return response.data
}

export const loginRequest = async (email: string, password: string): Promise<AuthResponse> => {
  const response = await publicClient.post<AuthResponse>('/auth/login', { email, password })
  return response.data
}

export const registerRequest = async (data: RegisterData): Promise<AuthResponse> => {
  const response = await publicClient.post<AuthResponse>('/auth/register', data)
  return response.data
}

// Ends the session on the server too (the cookie can't be cleared from here).
export const logoutRequest = async (): Promise<void> => {
  beginSignOut()
  await publicClient.post('/auth/logout', undefined, { timeout: 5000 })
}

export const forgotPasswordRequest = async (email: string): Promise<string> => {
  const response = await publicClient.post<{ message: string }>('/auth/forgot-password', { email })
  return response.data.message
}

export const resetPasswordRequest = async (token: string, password: string): Promise<string> => {
  const response = await publicClient.post<{ message: string }>('/auth/reset-password', {
    token,
    password,
  })
  return response.data.message
}

export const verifyEmailRequest = async (token: string): Promise<string> => {
  const response = await publicClient.post<{ message: string }>('/auth/verify-email', { token })
  return response.data.message
}

// The calls below need a signed-in user (a 401 ends the session, as everywhere).
export const getMeRequest = async (): Promise<SessionUser> => {
  const response = await apiClient.get<{ user: SessionUser }>('/auth/me')
  return response.data.user
}

export const resendVerificationRequest = async (): Promise<string> => {
  const response = await apiClient.post<{ message: string }>('/auth/send-verification')
  return response.data.message
}

export const deleteAccountRequest = async (email: string, password?: string): Promise<void> => {
  await apiClient.delete('/auth/account', { data: { email, password } })
}
