// The folder upload queue. It runs in the browser: every photo goes to the same
// POST /api/photos as a single upload, a few at a time. SignedInApp owns it, so a batch
// keeps going while the user opens other pages; it stops only when the app closes.

import { useEffect, useState } from 'react'
import { ApiError, errorMessage, isAbortError } from '../api/http'
import { currentPhotos, type UploadOptions } from '../api/photos'
import { identifyPhoto, type PhotoSource } from '../lib/photoSource'
import { measureUploadLimit, uploadLimit } from '../lib/identifySpeed'
import { fileKey } from '../lib/uploadQueue'
import type { UploadItem } from '../lib/uploadQueue'
import type { Photo } from '../types/api'

const CURRENT_AT_ONCE = 500
const UPLOAD_FAILED = "That didn't upload."

type Actions = {
  add: (files: PhotoSource[], place?: string | null) => number // returns how many were new (the same file twice is left out)
  stop: () => void // cancels the running uploads; they go back to waiting
  resume: () => void
  retry: (id: number) => void // one failed photo
  retryFailed: () => void // every failed photo
  keepBoth: (id: number) => void // saves a photo the user already has a second time
  refresh: () => Promise<void> // asks how the uploaded photos are now: a burst names its unsure birds
  clear: () => void // empties the list (and cancels anything still running)
}

type Shown = {
  items: UploadItem[] // in the order they were chosen
  stopped: boolean // true after stop(): waiting photos stay put until resume()
}

export type UploadQueue = Shown & Actions & { running: boolean } // running: an upload is on its way

type Settings = {
  upload: (file: PhotoSource, signal: AbortSignal, options: UploadOptions) => Promise<Photo>
  concurrency: () => number // how many uploads run at once; asked again before each one
  measure: () => Promise<void> // looks how many the computer can take now
  current: (ids: number[]) => Promise<Photo[]>
}

// The queue itself, with no React in it. It keeps the rows, starts uploads up to the limit
// and calls `show` with a fresh copy of the state after every change.
function createQueue(settings: Settings, show: (shown: Shown) => void): Actions {
  let items: UploadItem[] = []
  let stopped = false
  let nextId = 1
  let finished = 0
  const controllers = new Map<number, AbortController>() // one per running upload

  const publish = () => show({ items, stopped })

  // Changes one row. The other rows keep their identity, so their components do not redraw.
  function patch(id: number, change: Partial<UploadItem>) {
    items = items.map((item) => (item.id === id ? { ...item, ...change } : item))
  }

  function begin(item: UploadItem) {
    if (!item.file) return
    const controller = new AbortController()
    controllers.set(item.id, controller)
    patch(item.id, { state: 'uploading', error: null })
    // True while this upload is still the one the row is waiting for (not stopped or cleared).
    const current = () => controllers.get(item.id) === controller
    settings
      .upload(item.file, controller.signal, {
        place: item.place,
        keepDuplicate: item.keepDuplicate,
      })
      .then((photo) => {
        if (!current()) return
        controllers.delete(item.id)
        patch(item.id, { state: 'done', photo, file: null, finished: ++finished })
        pump()
      })
      .catch((error: unknown) => {
        if (!current() || isAbortError(error)) return
        controllers.delete(item.id)
        const duplicateOf = error instanceof ApiError ? error.photoId : null
        patch(item.id, {
          ...(duplicateOf === null
            ? { state: 'failed', error: errorMessage(error, UPLOAD_FAILED) }
            : { state: 'duplicate', duplicateOf }),
          finished: ++finished,
        })
        pump()
      })
  }

  // Starts waiting photos, in the order they were chosen, until the limit is reached.
  function pump() {
    while (!stopped && controllers.size < settings.concurrency()) {
      const next = items.find((item) => item.state === 'waiting')
      if (!next) break
      begin(next)
    }
    publish()
  }

  // Starts with the number known so far, and adds more when the computer can take them.
  function start() {
    stopped = false
    pump()
    void settings.measure().then(pump)
  }

  function cancelAll() {
    for (const controller of controllers.values()) controller.abort()
    controllers.clear()
  }

  return {
    add(files, place = null) {
      const known = new Set(items.map((item) => item.key))
      const fresh: UploadItem[] = []
      for (const file of files) {
        const key = fileKey(file)
        if (known.has(key)) continue
        known.add(key)
        fresh.push({
          id: nextId++,
          key,
          name: file.name,
          file,
          place,
          keepDuplicate: false,
          duplicateOf: null,
          state: 'waiting',
          photo: null,
          error: null,
          finished: 0,
        })
      }
      if (fresh.length === 0) return 0
      items = [...items, ...fresh]
      start() // choosing more photos starts a stopped queue again
      return fresh.length
    },
    stop() {
      stopped = true
      cancelAll()
      items = items.map((item) =>
        item.state === 'uploading' ? { ...item, state: 'waiting' } : item,
      )
      publish()
    },
    resume() {
      start()
    },
    retry(id) {
      if (items.find((item) => item.id === id)?.state !== 'failed') return
      patch(id, { state: 'waiting', error: null, finished: 0 })
      stopped = false
      pump()
    },
    retryFailed() {
      items = items.map((item) =>
        item.state === 'failed' ? { ...item, state: 'waiting', error: null, finished: 0 } : item,
      )
      stopped = false
      pump()
    },
    keepBoth(id) {
      if (items.find((item) => item.id === id)?.state !== 'duplicate') return
      patch(id, { state: 'waiting', keepDuplicate: true, duplicateOf: null, finished: 0 })
      stopped = false
      pump()
    },
    async refresh() {
      const ids = items.flatMap(({ photo }) => photo?.id ?? [])
      if (ids.length === 0) return
      const fresh = new Map<number, Photo>()
      for (let i = 0; i < ids.length; i += CURRENT_AT_ONCE) {
        const photos = await settings.current(ids.slice(i, i + CURRENT_AT_ONCE))
        for (const photo of photos) fresh.set(photo.id, photo)
      }
      items = items.map((item) => {
        const photo = item.photo && fresh.get(item.photo.id)
        return photo ? { ...item, photo } : item
      })
      publish()
    },
    clear() {
      cancelAll()
      items = []
      stopped = false
      publish()
    },
  }
}

type Options = Partial<Settings> // tests pass a fake `upload`

// The options are read once, when the hook starts.
export function useUploadQueue(options: Options = {}): UploadQueue {
  const [shown, setShown] = useState<Shown>({ items: [], stopped: false })
  const [queue] = useState(() =>
    createQueue(
      {
        upload: options.upload ?? identifyPhoto,
        concurrency: options.concurrency ?? uploadLimit,
        measure: options.measure ?? measureUploadLimit,
        current: options.current ?? currentPhotos,
      },
      setShown,
    ),
  )

  // The app is closing (the user signed out): nothing may keep uploading.
  useEffect(() => () => queue.clear(), [queue])

  // Closing or reloading the tab would lose the rest of the batch: ask first, but only
  // while something is uploading.
  const running = shown.items.some((item) => item.state === 'uploading')
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = '' // some browsers still need this to show their question
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  // The batch is through: the later photos of a burst may have named birds on the earlier ones.
  const uploaded = shown.items.filter((item) => item.state === 'done').length
  useEffect(() => {
    if (running || uploaded === 0) return
    queue.refresh().catch(() => {
      // The rows stay as they were when each photo was uploaded.
    })
  }, [running, uploaded, queue])

  return { ...shown, ...queue, running }
}
