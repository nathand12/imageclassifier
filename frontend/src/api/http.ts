// The one place that calls fetch. Every other api file goes through `request`.
//
// What it does for you:
//   - sends and receives JSON, with the session cookie (same origin);
//   - turns every error into an ApiError holding the status and the backend's sentence;
//   - adds the CSRF header on POST, PATCH and DELETE;
//   - tells the login hook about any 401 (see setUnauthorizedHandler).

import { config } from '../config'
import type { CsrfResponse, ProblemDetail } from '../types/api'

export type FieldError = { field: string; message: string }

export class ApiError extends Error {
  status: number // HTTP status; 0 when the server could not be reached
  detail: string // one sentence that is safe to show to the user
  fields: FieldError[]
  photoId: number | null // the photo the user already has, when an upload is a duplicate

  constructor(
    status: number,
    detail: string,
    fields: FieldError[] = [],
    photoId: number | null = null,
  ) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.fields = fields
    this.photoId = photoId
  }
}

// True when a request was cancelled with an AbortController. Hooks ignore these.
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

// The sentence to show for any error: the backend's own sentence if there is one,
// otherwise the fallback the caller gives.
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.detail ? error.detail : fallback
}

// The backend's message for each invalid field, by field name, ready to show under the input:
// { password: "Must be between 12 and 72 characters." }. Empty for any other error.
export function fieldErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {}
  if (!(error instanceof ApiError)) return result
  for (const { field, message } of error.fields) {
    const sentence = `${message.charAt(0).toUpperCase()}${message.slice(1)}.`
    // One field can break two rules ("not empty" and "3 to 50 characters"): show both.
    result[field] = result[field] ? `${result[field]} ${sentence}` : sentence
  }
  return result
}

// ---------- 401 handling ----------

let onUnauthorized: (() => void) | null = null

// useAuth registers a function here. It is called for every 401 answer, so a session
// that ends while the app is open sends the user back to the login page.
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

// ---------- CSRF ----------

const CSRF_COOKIE = 'XSRF-TOKEN'
const CSRF_HEADER = 'X-XSRF-TOKEN'

function readCookie(name: string): string | null {
  for (const part of document.cookie.split('; ')) {
    const [key, ...rest] = part.split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

// Reads the token fresh every time: it changes after login and logout, so we never store it.
async function getCsrfToken(): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE)
  if (existing) return existing
  // No cookie yet: ask the backend for one. Its answer sets the cookie.
  await send('GET', '/api/auth/csrf')
  return readCookie(CSRF_COOKIE)
}

// ---------- requests ----------

export type Query = Record<string, string | number | null | undefined>

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown // sent as JSON
  query?: Query // null and undefined values are left out
  signal?: AbortSignal
}

// Builds "/api/birds?q=robin&limit=24" (plus the base URL when one is configured).
export function apiUrl(path: string, query?: Query): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return `${config.apiBaseUrl}${path}${text ? `?${text}` : ''}`
}

// Calls fetch and turns failures into ApiError. Returns the Response for a 2xx answer.
async function send(
  method: string,
  path: string,
  options: {
    query?: Query
    body?: BodyInit
    headers?: Record<string, string>
    signal?: AbortSignal
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }

  if (method !== 'GET') {
    const token = await getCsrfToken()
    if (token) headers[CSRF_HEADER] = token
  }

  let response: Response
  try {
    response = await fetch(apiUrl(path, options.query), {
      method,
      headers,
      body: options.body,
      credentials: 'same-origin',
      signal: options.signal,
    })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new ApiError(0, "We couldn't reach the server.")
  }

  if (!response.ok) {
    if (response.status === 401 && onUnauthorized) onUnauthorized()
    throw await toApiError(response)
  }
  return response
}

async function toApiError(response: Response): Promise<ApiError> {
  let problem: ProblemDetail = {}
  try {
    problem = (await response.json()) as ProblemDetail
  } catch {
    // The body was empty or not JSON; the fallback sentence below is used.
  }
  const detail = problem.detail || 'Something went wrong on our side.'
  return new ApiError(response.status, detail, problem.fields ?? [], problem.photo_id ?? null)
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

// A normal JSON request. T is the type of the answer.
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const hasBody = options.body !== undefined
  const response = await send(method, path, {
    query: options.query,
    body: hasBody ? JSON.stringify(options.body) : undefined,
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    signal: options.signal,
  })
  return readJson<T>(response)
}

// A multipart upload with one file part. The browser sets the Content-Type (with the boundary).
export async function uploadFile<T>(
  path: string,
  fieldName: string,
  file: File,
  signal?: AbortSignal,
  extra: Record<string, string> = {}, // more form fields
): Promise<T> {
  const form = new FormData()
  form.append(fieldName, file, file.name) // the name is sent explicitly so it always arrives
  for (const [name, value] of Object.entries(extra)) form.append(name, value)
  const response = await send('POST', path, { body: form, signal })
  return readJson<T>(response)
}

// Re-exported so auth.ts can offer the endpoint as a function too.
export async function fetchCsrfToken(): Promise<CsrfResponse> {
  return request<CsrfResponse>('/api/auth/csrf')
}
