import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse, delay } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { loginUser } from '../api/auth'
import { findBird } from '../mocks/fixtures/birds'
import { server } from '../mocks/server'
import { TEST_USER } from '../mocks/state'
import { clearBirdCache, useBird } from './useBird'

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })

describe('useBird', () => {
  beforeEach(() => clearBirdCache())

  it('loads a bird and turns it into a view', async () => {
    await signIn()
    const { result } = renderHook(() => useBird('turdus_migratorius'))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    if (result.current.status === 'ready') {
      expect(result.current.bird.commonName).toBe('American Robin')
    }
  })

  it('shows a cached bird at once, with no loading state', async () => {
    await signIn()
    const first = renderHook(() => useBird('turdus_migratorius'))
    await waitFor(() => expect(first.result.current.status).toBe('ready'))
    const second = renderHook(() => useBird('turdus_migratorius'))
    expect(second.result.current.status).toBe('ready')
  })

  it('reports notFound for a 404', async () => {
    await signIn()
    const { result } = renderHook(() => useBird('no_such_bird'))
    await waitFor(() => expect(result.current.status).toBe('notFound'))
  })

  it('cancels the old request when the id changes', async () => {
    await signIn()
    // The robin answers slowly; the cardinal at once.
    server.use(
      http.get('/api/birds/:id', async ({ params }) => {
        if (params.id === 'turdus_migratorius') await delay(200)
        return HttpResponse.json(findBird(String(params.id)))
      }),
    )
    const { result, rerender } = renderHook(({ id }) => useBird(id), {
      initialProps: { id: 'turdus_migratorius' },
    })
    rerender({ id: 'cardinalis_cardinalis' })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await delay(350) // the slow robin answer would have arrived by now
    // It was cancelled, so it never reached the cache: the robin starts from loading.
    rerender({ id: 'turdus_migratorius' })
    expect(result.current.status).toBe('loading')
  })

  it('retry repeats a failed request', async () => {
    await signIn()
    let calls = 0
    server.use(
      http.get('/api/birds/:id', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json({ detail: 'Boom' }, { status: 500 })
          : HttpResponse.json({ id: 'x' })
      }),
    )
    const { result } = renderHook(() => useBird('turdus_migratorius'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    if (result.current.status === 'error') result.current.retry()
    await waitFor(() => expect(calls).toBe(2))
  })
})
