import { http, HttpResponse } from 'msw'
import { refreshCsrf, rememberSession, state } from '../state'
import { check, problem } from './helpers'

const publicUser = (u: { id: number; username: string; email: string }) => ({
  id: u.id,
  username: u.username,
  email: u.email,
})

export const authHandlers = [
  http.get('/api/auth/csrf', ({ request }) => {
    check(request, false)
    return HttpResponse.json({ token: state.csrf, header_name: 'X-XSRF-TOKEN' })
  }),

  http.post('/api/auth/register', async ({ request }) => {
    const failed = check(request, false)
    if (failed) return failed
    const body = (await request.json()) as { username?: string; email?: string; password?: string }
    const fields: { field: string; message: string }[] = []
    if (!body.username || body.username.length < 3 || body.username.length > 50) {
      fields.push({ field: 'username', message: 'must be between 3 and 50 characters' })
    }
    if (!body.email || !/^\S+@\S+\.\S+$/.test(body.email)) {
      fields.push({ field: 'email', message: 'must be a valid email address' })
    }
    if (!body.password || body.password.length < 12 || body.password.length > 72) {
      fields.push({ field: 'password', message: 'must be between 12 and 72 characters' })
    }
    if (fields.length > 0) return problem(400, 'Some fields are not valid.', fields)
    const email = body.email!.toLowerCase()
    if (state.users.some((u) => u.email.toLowerCase() === email)) {
      return problem(409, 'That email is already in use.')
    }
    if (state.users.some((u) => u.username.toLowerCase() === body.username!.toLowerCase())) {
      return problem(409, 'That username is already taken.')
    }
    const user = {
      id: state.nextUserId++,
      username: body.username!,
      email,
      password: body.password!,
    }
    state.users.push(user)
    return HttpResponse.json(publicUser(user), { status: 201 })
  }),

  http.post('/api/auth/login', async ({ request }) => {
    const failed = check(request, false)
    if (failed) return failed
    const body = (await request.json()) as { email?: string; password?: string }
    const user = state.users.find(
      (u) =>
        u.email.toLowerCase() === (body.email ?? '').toLowerCase() && u.password === body.password,
    )
    if (!user) return problem(401, 'Email or password is wrong.')
    state.sessionUserId = user.id
    rememberSession(user.id)
    refreshCsrf() // the token changes after login
    return HttpResponse.json(publicUser(user))
  }),

  http.get('/api/auth/me', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const user = state.users.find((u) => u.id === state.sessionUserId)!
    return HttpResponse.json(publicUser(user))
  }),

  http.post('/api/auth/logout', ({ request }) => {
    const failed = check(request, false)
    if (failed) return failed
    state.sessionUserId = null
    rememberSession(null)
    refreshCsrf()
    return new HttpResponse(null, { status: 204 })
  }),
]
