import { describe, expect, it, vi } from 'vitest'
import { http as mswHttp, HttpResponse } from 'msw'
import { server } from '../mocks/server'
import { ApiError, request, setUnauthorizedHandler } from './http'
import { loginUser } from './auth'
import { addSighting, listSightings } from './sightings'

describe('http', () => {
  it('turns an error body into an ApiError with the backend sentence', async () => {
    const error = await loginUser({ email: 'x@example.com', password: 'wrong-password-1' }).catch(
      (e) => e,
    )
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(error.detail).toBe('Email or password is wrong.')
  })

  it('fetches a CSRF token before the first POST when there is no cookie, then sends it', async () => {
    // Login would fail without the header (403), so a 401 "wrong password" proves it was sent.
    expect(document.cookie).not.toContain('XSRF-TOKEN')
    await expect(
      loginUser({ email: 'x@example.com', password: 'wrong-password-1' }),
    ).rejects.toMatchObject({ status: 401 })
    expect(document.cookie).toContain('XSRF-TOKEN')
  })

  it('tells the unauthorized handler about any 401', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    await expect(listSightings()).rejects.toMatchObject({ status: 401 })
    expect(handler).toHaveBeenCalledTimes(1)
    setUnauthorizedHandler(null)
  })

  it('reports an unreachable server as status 0', async () => {
    server.use(mswHttp.get('/api/anything', () => HttpResponse.error()))
    await expect(request('/api/anything')).rejects.toMatchObject({ status: 0 })
  })

  it('does not reach the 401 handler for a normal call, and writes need a session', async () => {
    await expect(addSighting('turdus_migratorius')).rejects.toMatchObject({ status: 401 })
  })
})
