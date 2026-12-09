// Auth endpoints (API.md section 3).

import type { CsrfResponse, LoginRequest, RegisterRequest, User } from '../types/api'
import { fetchCsrfToken, request } from './http'

// GET /api/auth/csrf. http.ts calls this for you when the cookie is missing.
export function fetchCsrf(): Promise<CsrfResponse> {
  return fetchCsrfToken()
}

// POST /api/auth/register. Does NOT sign the user in: call login next.
export function registerUser(body: RegisterRequest): Promise<User> {
  return request<User>('/api/auth/register', { method: 'POST', body })
}

// POST /api/auth/login. Starts the session.
export function loginUser(body: LoginRequest): Promise<User> {
  return request<User>('/api/auth/login', { method: 'POST', body })
}

// GET /api/auth/me. Throws ApiError 401 when nobody is signed in.
export function fetchMe(signal?: AbortSignal): Promise<User> {
  return request<User>('/api/auth/me', { signal })
}

// POST /api/auth/logout. Answers 204.
export function logoutUser(): Promise<void> {
  return request<void>('/api/auth/logout', { method: 'POST' })
}
