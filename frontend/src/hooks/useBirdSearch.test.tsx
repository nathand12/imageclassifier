import { renderHook, waitFor, act } from '@testing-library/react'
import { http, HttpResponse, delay } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../mocks/server'
import { TEST_USER } from '../mocks/state'
import { loginUser } from '../api/auth'
import { useBirdSearch } from './useBirdSearch'

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })

describe('useBirdSearch', () => {
  it('loads one page, then another', async () => {
    await signIn()
    const { result, rerender } = renderHook(({ page }) => useBirdSearch({ limit: 10, page }), {
      initialProps: { page: 1 },
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.items).toHaveLength(10)
    const first = result.current.items[0].id
    const total = result.current.total
    rerender({ page: 2 })
    expect(result.current).toMatchObject({ status: 'loading', items: [], total }) // no jump
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.items).toHaveLength(10)
    expect(result.current.items[0].id).not.toBe(first)
  })

  it('discards the answer to an older search', async () => {
    await signIn()
    // The first search ("slow") answers late; the second one must win.
    server.use(
      http.get('/api/birds', async ({ request }) => {
        const q = new URL(request.url).searchParams.get('q')
        if (q === 'slow') await delay(300)
        return HttpResponse.json({
          items: [
            {
              id: q,
              common_name: q,
              scientific_name: q,
              family_common: '',
              habitat_primary: null,
              colors: { primary: [], accent: [] },
            },
          ],
          total: 1,
          next_cursor: null,
        })
      }),
    )
    const { result, rerender } = renderHook(({ q }) => useBirdSearch({ q }), {
      initialProps: { q: 'slow' },
    })
    rerender({ q: 'fast' })
    await waitFor(() => expect(result.current.items[0]?.id).toBe('fast'))
    await new Promise((r) => setTimeout(r, 500))
    expect(result.current.items[0].id).toBe('fast')
  })

  it('reports an error and recovers on retry', async () => {
    await signIn()
    server.use(
      http.get('/api/birds', () => HttpResponse.json({ detail: 'x' }, { status: 500 }), {
        once: true,
      }),
    )
    const { result } = renderHook(() => useBirdSearch())
    await waitFor(() => expect(result.current.status).toBe('error'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })
})
