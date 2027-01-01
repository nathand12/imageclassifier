import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../mocks/server'
import { measureUploadLimit, photosAtOnce, uploadLimit } from './identifySpeed'
import { setPreferences } from './preferences'

beforeEach(() => localStorage.clear())

describe('photosAtOnce', () => {
  it('follows the computer, and leaves the browser a free connection', () => {
    expect([1, 3, 5, 8].map((n) => photosAtOnce('auto', n))).toEqual([1, 3, 5, 5])
  })

  it('only gets lower with a setting', () => {
    expect([1, 3, 8].map((n) => photosAtOnce('balanced', n))).toEqual([1, 2, 3])
    expect([1, 3, 8].map((n) => photosAtOnce('light', n))).toEqual([1, 1, 1])
  })
})

describe('uploadLimit', () => {
  it('uses the answer of the model service, and keeps it when the service is away', async () => {
    server.use(http.get('/api/photos/limits', () => HttpResponse.json({ photos_at_once: 4 })))
    await measureUploadLimit()
    expect(uploadLimit()).toBe(4)
    server.use(http.get('/api/photos/limits', () => HttpResponse.json({}, { status: 503 })))
    await measureUploadLimit()
    expect(uploadLimit()).toBe(4)
    setPreferences({ identifySpeed: 'light' })
    expect(uploadLimit()).toBe(1)
  })
})
