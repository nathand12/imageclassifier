import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { loginUser } from '../api/auth'
import { server } from '../mocks/server'
import { TEST_USER } from '../mocks/state'
import { usePhotos } from './usePhotos'

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })

describe('usePhotos', () => {
  it('loads the first page with the total', async () => {
    await signIn()
    const { result } = renderHook(() => usePhotos('all'))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.total).toBe(4)
    expect(result.current.items).toHaveLength(4)
    expect(result.current.hasMore).toBe(false)
  })

  it('starts again when the filter changes', async () => {
    await signIn()
    const { result, rerender } = renderHook(({ show }) => usePhotos(show), {
      initialProps: { show: 'all' as 'all' | 'nobird' },
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    rerender({ show: 'nobird' })
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.items.map((p) => p.id)).toEqual([3])
  })

  it('appends the next page with loadMore', async () => {
    await signIn()
    const { result } = renderHook(() => usePhotos('all', 2))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.items).toHaveLength(2)
    expect(result.current.hasMore).toBe(true)
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.items).toHaveLength(4))
    expect(result.current.hasMore).toBe(false)
  })

  it('reports an error and recovers on retry', async () => {
    await signIn()
    server.use(
      http.get('/api/photos', () => HttpResponse.json({ detail: 'x' }, { status: 500 }), {
        once: true,
      }),
    )
    const { result } = renderHook(() => usePhotos('all'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })
})
