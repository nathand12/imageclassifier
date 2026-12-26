import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { loginUser } from '../api/auth'
import { server } from '../mocks/server'
import { TEST_USER, userData } from '../mocks/state'
import { usePhotos } from './usePhotos'
import type { PhotoFilter } from './usePhotos'

const filter = (over: Partial<PhotoFilter> = {}): PhotoFilter => ({
  show: 'all',
  species: null,
  q: '',
  sort: 'uploaded',
  page: 1,
  ...over,
})

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })

describe('usePhotos', () => {
  it('loads the first page with the total', async () => {
    await signIn()
    const { result } = renderHook(() => usePhotos(filter()))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.total).toBe(4)
    expect(result.current.items).toHaveLength(4)
  })

  it('starts again when the filter changes', async () => {
    await signIn()
    const { result, rerender } = renderHook(({ show }) => usePhotos(filter({ show })), {
      initialProps: { show: 'all' as 'all' | 'nobird' },
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    rerender({ show: 'nobird' })
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.items.map((p) => p.id)).toEqual([3])
  })

  it('shows one page at a time and keeps the total while the next one loads', async () => {
    await signIn()
    const { result, rerender } = renderHook(({ page }) => usePhotos(filter({ page }), 3), {
      initialProps: { page: 1 },
    })
    await waitFor(() => expect(result.current.items).toHaveLength(3))
    rerender({ page: 2 })
    expect(result.current.status).toBe('loading')
    expect(result.current.total).toBe(4)
    await waitFor(() => expect(result.current.items).toHaveLength(1))
  })

  it('looks again until a photo is identified', async () => {
    await signIn()
    const photo = userData(TEST_USER.id).photos[0]
    photo.status = 'PENDING'
    const { result } = renderHook(() => usePhotos(filter()))
    await waitFor(() => expect(result.current.items[0]?.status).toBe('PENDING'))
    photo.status = 'CLASSIFIED'
    await waitFor(() => expect(result.current.items[0].status).toBe('CLASSIFIED'), {
      timeout: 5000,
    })
  })

  it('reports an error and recovers on retry', async () => {
    await signIn()
    server.use(
      http.get('/api/photos', () => HttpResponse.json({ detail: 'x' }, { status: 500 }), {
        once: true,
      }),
    )
    const { result } = renderHook(() => usePhotos(filter()))
    await waitFor(() => expect(result.current.status).toBe('error'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })
})
