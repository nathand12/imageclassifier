// Small helpers shared by the mock handlers: error bodies, login and CSRF checks.

import { HttpResponse } from 'msw'
import { setCsrfCookie, state } from '../state'

// An error in the backend's ProblemDetail shape.
export function problem(
  status: number,
  detail: string,
  fields?: { field: string; message: string }[],
  extra: Record<string, unknown> = {},
) {
  const titles: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    409: 'Conflict',
    413: 'Payload Too Large',
    415: 'Unsupported Media Type',
  }
  return HttpResponse.json(
    {
      type: 'about:blank',
      title: titles[status] ?? 'Error',
      status,
      detail,
      ...(fields ? { fields } : {}),
      ...extra,
    },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split('; ')) {
    const [key, ...rest] = part.split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

// Like the real backend: every GET sets or refreshes the XSRF-TOKEN cookie.
export function touchCsrfCookie(request: Request): void {
  if (request.method === 'GET') setCsrfCookie()
}

// Returns an error response to send back, or null when the request may go on.
// `needsLogin` is false for register, login and csrf.
export function check(request: Request, needsLogin = true): Response | null {
  touchCsrfCookie(request)
  if (request.method !== 'GET') {
    const header = request.headers.get('X-XSRF-TOKEN')
    if (!header || header !== readCookie('XSRF-TOKEN')) {
      return problem(403, 'Your session expired. Reload the page and try again.')
    }
  }
  if (needsLogin && state.sessionUserId === null) return problem(401, 'You need to sign in.')
  return null
}

// The signed-in user's id. Call only after check() passed.
export function currentUserId(): number {
  return state.sessionUserId ?? 0
}

// Reads ?limit= and ?cursor= (the cursor is the row offset). Returns null for bad values.
export function readPaging(url: URL): { limit: number; offset: number } | null {
  const limitText = url.searchParams.get('limit')
  const limit = limitText === null ? 24 : Number(limitText)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return null
  const cursor = url.searchParams.get('cursor')
  const offset = cursor === null || cursor === '' ? 0 : Number(cursor)
  if (!Number.isInteger(offset) || offset < 0) return null
  return { limit, offset }
}

export function pageOf<T>(all: T[], limit: number, offset: number) {
  const end = offset + limit
  return {
    items: all.slice(offset, end),
    total: all.length,
    next_cursor: end < all.length ? String(end) : null,
  }
}
