import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse, delay } from 'msw'
import { describe, expect, it } from 'vitest'
import { loginUser } from '../api/auth'
import { server } from '../mocks/server'
import { TEST_USER } from '../mocks/state'
import { usePhoto } from './usePhoto'

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })

describe('usePhoto', () => {
  it('loads a photo as a display-ready view', async () => {
    await signIn()
    const { result } = renderHook(() => usePhoto('2'))
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    if (result.current.status !== 'ready') throw new Error('not ready')
    expect(result.current.photo.detections).toHaveLength(3)
    expect(result.current.photo.detections[0].name).toBe('American Robin')
  })

  it('reports not found for an unknown photo', async () => {
    await signIn()
    const { result } = renderHook(() => usePhoto('999'))
    await waitFor(() => expect(result.current.status).toBe('notFound'))
  })

  it('reports an error and recovers on retry', async () => {
    await signIn()
    server.use(
      http.get('/api/photos/:id', () => HttpResponse.json({ detail: 'x' }, { status: 500 }), {
        once: true,
      }),
    )
    const { result } = renderHook(() => usePhoto('1'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    const failed = result.current
    if (failed.status !== 'error') throw new Error('not an error')
    act(() => failed.retry())
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })

  it('review changes the bird, and undo changes it back', async () => {
    await signIn()
    const { result } = renderHook(() => usePhoto('1'))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    const ready = () => {
      if (result.current.status !== 'ready') throw new Error('not ready')
      return result.current
    }
    await act(() => ready().review(11, 'confirm'))
    expect(ready().photo.detections[0].reviewStatus).toBe('CONFIRMED')
    await act(() => ready().review(11, 'correct', 'cyanocitta_cristata'))
    expect(ready().photo.detections[0].reviewStatus).toBe('CORRECTED')
    expect(ready().photo.detections[0].name).toBe('Blue Jay')
    await act(() => ready().review(11, 'undo'))
    expect(ready().photo.detections[0].reviewStatus).toBe('UNREVIEWED')
  })

  it('reclassify finishes a failed photo', async () => {
    await signIn()
    const { result } = renderHook(() => usePhoto('4'))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    if (result.current.status !== 'ready') throw new Error('not ready')
    expect(result.current.photo.failed).toBe(true)
    await act(() => (result.current.status === 'ready' ? result.current.reclassify() : undefined))
    await waitFor(() => {
      if (result.current.status !== 'ready') throw new Error('not ready')
      expect(result.current.photo.failed).toBe(false)
    })
  })

  it('discards the answer for an older id', async () => {
    await signIn()
    server.use(
      http.get('/api/photos/:id', async ({ params }) => {
        if (params.id === '1') await delay(300)
        return HttpResponse.json({
          id: Number(params.id),
          original_name: `photo${params.id}.jpg`,
          uploaded_at: '2027-01-01T00:00:00Z',
          taken_at: null,
          camera: null,
          width: 10,
          height: 10,
          status: 'CLASSIFIED',
          model_version: 'x',
          detections: [],
        })
      }),
    )
    const { result, rerender } = renderHook(({ id }) => usePhoto(id), { initialProps: { id: '1' } })
    rerender({ id: '2' })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await new Promise((r) => setTimeout(r, 500))
    if (result.current.status !== 'ready') throw new Error('not ready')
    expect(result.current.photo.id).toBe(2)
  })
})
