import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { UploadOptions } from '../api/photos'
import type { PhotoSource } from '../lib/photoSource'
import type { Photo } from '../types/api'
import { useUploadQueue } from './useUploadQueue'

const photoFor = (name: string, id: number): Photo => ({
  id,
  original_name: name,
  uploaded_at: '2026-05-01T10:00:00Z',
  taken_at: null,
  camera: null,
  place: null,
  width: 4000,
  height: 3000,
  status: 'CLASSIFIED',
  model_version: 'mock',
  detections: [],
})

// A stand-in for uploadPhoto: every call waits until the test finishes it by file name.
function fakeUpload() {
  type Call = { resolve: (photo: Photo) => void; reject: (error: unknown) => void }
  const calls = new Map<string, Call>()
  const started: string[] = []
  let running = 0
  let most = 0
  let nextId = 100

  const upload = vi.fn((file: PhotoSource, signal: AbortSignal, options: UploadOptions) => {
    void options // recorded by vi.fn, for the tests that look at it
    started.push(file.name)
    running++
    most = Math.max(most, running)
    return new Promise<Photo>((resolve, reject) => {
      calls.set(file.name, { resolve, reject })
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }).finally(() => {
      running--
    })
  })

  return {
    upload,
    started,
    most: () => most,
    running: () => running,
    succeed: (name: string) => act(async () => calls.get(name)?.resolve(photoFor(name, nextId++))),
    fail: (name: string, error: unknown) => act(async () => calls.get(name)?.reject(error)),
  }
}

const files = (...names: string[]) =>
  names.map((name) => new File(['x'], name, { type: 'image/jpeg', lastModified: 1 }))

// Two at a time keeps the lists below short; the app measures its own number.
function setup(names: string[] = [], concurrency = 2) {
  const fake = fakeUpload()
  const { result, unmount } = renderHook(() =>
    useUploadQueue({
      upload: fake.upload,
      concurrency: () => concurrency,
      measure: async () => {},
    }),
  )
  if (names.length > 0) act(() => void result.current.add(files(...names)))
  const states = () => result.current.items.map((item) => `${item.name}:${item.state}`)
  return { fake, result, unmount, states }
}

describe('useUploadQueue', () => {
  it('sends more at once when the computer can take them, and fewer after a change', async () => {
    let limit = 1
    const fake = fakeUpload()
    const { result } = renderHook(() =>
      useUploadQueue({
        upload: fake.upload,
        concurrency: () => limit,
        measure: async () => void (limit = 3),
      }),
    )
    await act(async () => void result.current.add(files('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg')))
    expect(fake.started).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
    limit = 1
    await fake.succeed('a.jpg')
    expect(fake.started).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  })

  it('uploads a few at a time, in the order chosen', async () => {
    const { fake, result, states } = setup(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'])
    expect(states()).toEqual([
      'a.jpg:uploading',
      'b.jpg:uploading',
      'c.jpg:waiting',
      'd.jpg:waiting',
      'e.jpg:waiting',
    ])
    expect(result.current.running).toBe(true)

    await fake.succeed('b.jpg')
    expect(fake.started).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
    await fake.succeed('a.jpg')
    await fake.succeed('c.jpg')
    await fake.succeed('d.jpg')
    await fake.succeed('e.jpg')

    expect(fake.started).toEqual(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'])
    expect(fake.most()).toBe(2) // never more than the limit
    expect(result.current.items.every((item) => item.state === 'done')).toBe(true)
    expect(result.current.running).toBe(false)
  })

  it('keeps the answer of a finished photo and lets go of its file', async () => {
    const { fake, result } = setup(['a.jpg'])
    await fake.succeed('a.jpg')
    const [item] = result.current.items
    expect(item.photo?.original_name).toBe('a.jpg')
    expect(item.file).toBeNull()
    expect(item.finished).toBe(1)
  })

  it('marks a failed upload with the backend sentence and carries on', async () => {
    const { fake, result, states } = setup(['a.jpg', 'b.jpg', 'c.jpg'])
    await fake.fail('a.jpg', new ApiError(413, 'That file is larger than 20 MB.'))
    expect(states()).toEqual(['a.jpg:failed', 'b.jpg:uploading', 'c.jpg:uploading'])
    expect(result.current.items[0].error).toBe('That file is larger than 20 MB.')

    await fake.fail('b.jpg', new Error('boom'))
    expect(result.current.items[1].error).toBe("That didn't upload.")
  })

  it('retries one failed photo, or all of them', async () => {
    const { fake, result, states } = setup(['a.jpg', 'b.jpg'])
    await fake.fail('a.jpg', new ApiError(0, "We couldn't reach the server."))
    await fake.fail('b.jpg', new ApiError(0, "We couldn't reach the server."))
    expect(states()).toEqual(['a.jpg:failed', 'b.jpg:failed'])

    act(() => result.current.retry(result.current.items[1].id))
    expect(states()).toEqual(['a.jpg:failed', 'b.jpg:uploading'])
    expect(result.current.items[1].error).toBeNull()
    await fake.succeed('b.jpg')

    act(() => result.current.retryFailed())
    expect(states()).toEqual(['a.jpg:uploading', 'b.jpg:done'])
    await fake.succeed('a.jpg')
    expect(states()).toEqual(['a.jpg:done', 'b.jpg:done'])
    expect(fake.upload).toHaveBeenCalledTimes(4)
  })

  it('stop cancels the running uploads and leaves the rest; resume carries on', async () => {
    const { fake, result, states } = setup(['a.jpg', 'b.jpg', 'c.jpg'])
    await fake.succeed('a.jpg')
    const signals = fake.upload.mock.calls.map((call) => call[1])

    await act(async () => result.current.stop())
    expect(signals.map((signal) => signal.aborted)).toEqual([false, true, true])
    expect(fake.running()).toBe(0)
    expect(result.current.stopped).toBe(true)
    expect(result.current.running).toBe(false)
    expect(states()).toEqual(['a.jpg:done', 'b.jpg:waiting', 'c.jpg:waiting'])
    expect(fake.upload).toHaveBeenCalledTimes(3) // nothing new started

    act(() => result.current.resume())
    expect(result.current.stopped).toBe(false)
    expect(states()).toEqual(['a.jpg:done', 'b.jpg:uploading', 'c.jpg:uploading'])
    await fake.succeed('b.jpg')
    await fake.succeed('c.jpg')
    expect(result.current.items.every((item) => item.state === 'done')).toBe(true)
  })

  it('clear empties the list and cancels what was running', async () => {
    const { fake, result } = setup(['a.jpg', 'b.jpg', 'c.jpg'])
    await act(async () => result.current.clear())
    expect(result.current.items).toEqual([])
    expect(fake.running()).toBe(0)
    expect(fake.upload).toHaveBeenCalledTimes(2)
  })

  it('leaves out a file that is already in the list', () => {
    const { fake, result } = setup(['a.jpg', 'b.jpg'])
    let added = 0
    act(() => {
      added = result.current.add(files('b.jpg', 'c.jpg', 'c.jpg'))
    })
    expect(added).toBe(1)
    expect(result.current.items.map((item) => item.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])

    // The same name with another date is another photo.
    act(() => {
      added = result.current.add([new File(['x'], 'a.jpg', { lastModified: 2 })])
    })
    expect(added).toBe(1)
    expect(fake.most()).toBe(2)
  })

  it('adds to a running batch without starting more than the limit', async () => {
    const { fake, result, states } = setup(['a.jpg', 'b.jpg'])
    act(() => void result.current.add(files('c.jpg')))
    expect(states()).toEqual(['a.jpg:uploading', 'b.jpg:uploading', 'c.jpg:waiting'])
    await fake.succeed('a.jpg')
    expect(states()).toEqual(['a.jpg:done', 'b.jpg:uploading', 'c.jpg:uploading'])
    expect(fake.most()).toBe(2)
  })

  it('warns before the tab closes only while something uploads', async () => {
    const { fake } = setup(['a.jpg'])
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(closing()).toBe(true)
    await fake.succeed('a.jpg')
    expect(closing()).toBe(false)
  })

  it('cancels everything when the app closes', async () => {
    const { fake, unmount } = setup(['a.jpg', 'b.jpg', 'c.jpg'])
    await act(async () => unmount())
    expect(fake.running()).toBe(0)
    expect(fake.upload).toHaveBeenCalledTimes(2)
  })

  it('skips a photo the user already has, and keeps both when asked', async () => {
    const { fake, result, states } = setup(['a.jpg'])
    await fake.fail('a.jpg', new ApiError(409, 'You already have this photo.', [], 7))
    expect(states()).toEqual(['a.jpg:duplicate'])
    expect(result.current.items[0].duplicateOf).toBe(7)

    act(() => result.current.keepBoth(result.current.items[0].id))
    expect(fake.upload.mock.lastCall?.[2]).toMatchObject({ keepDuplicate: true })
    await fake.succeed('a.jpg')
    expect(states()).toEqual(['a.jpg:done'])
  })

  it('asks for the photos again when all are through: a burst names its unsure birds', async () => {
    const fake = fakeUpload()
    const current = vi.fn(async (ids: number[]) =>
      ids.map((id) => ({ ...photoFor('now.jpg', id), group_id: 7 })),
    )
    const { result } = renderHook(() => useUploadQueue({ upload: fake.upload, current }))
    act(() => void result.current.add(files('a', 'b')))
    await fake.succeed('a')
    expect(current).not.toHaveBeenCalled()
    await fake.succeed('b')
    expect(current).toHaveBeenCalledExactlyOnceWith([100, 101])
    expect(result.current.items.map((item) => item.photo?.group_id)).toEqual([7, 7])
  })

  it('sends the place of the photos along', () => {
    const { fake, result } = setup()
    act(() => void result.current.add(files('a.jpg'), 'Seattle, Washington'))
    expect(fake.upload.mock.lastCall?.[2]).toMatchObject({ place: 'Seattle, Washington' })
  })
})
