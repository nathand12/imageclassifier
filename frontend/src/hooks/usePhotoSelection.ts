// The photos the user has picked on My photos. They stay picked on other pages of the list.

import { useState } from 'react'
import type { PhotoSummary } from '../types/api'

export type PhotoSelection = {
  active: boolean // a click on a card picks it instead of opening it
  photos: PhotoSummary[] // in the order they were picked
  has: (id: number) => boolean
  start: () => void
  stop: () => void // also forgets the picked photos
  // Picks a photo or lets go of it. With `range`, picks all from the last one up to this one.
  toggle: (photo: PhotoSummary, range?: boolean) => void
  add: (photos: PhotoSummary[]) => void
  remove: (ids: number[]) => void
  clear: () => void
}

const NONE: PhotoSummary[] = []

export function usePhotoSelection(items: PhotoSummary[]): PhotoSelection {
  const [active, setActive] = useState(false)
  const [photos, setPhotos] = useState(NONE)
  const [last, setLast] = useState<number | null>(null) // the photo that was clicked last
  const has = (id: number) => photos.some((photo) => photo.id === id)

  function add(more: PhotoSummary[]) {
    setActive(true)
    setPhotos((old) => [...old, ...more.filter(({ id }) => !old.some((p) => p.id === id))])
  }

  function toggle(photo: PhotoSummary, range = false) {
    const from = items.findIndex(({ id }) => id === last)
    const to = items.findIndex(({ id }) => id === photo.id)
    setLast(photo.id)
    if (range && from >= 0 && to >= 0) {
      add(items.slice(Math.min(from, to), Math.max(from, to) + 1))
    } else if (has(photo.id)) {
      setPhotos((old) => old.filter(({ id }) => id !== photo.id))
    } else add([photo])
  }

  function clear() {
    setPhotos(NONE)
    setLast(null)
  }

  return {
    active,
    photos,
    has,
    start: () => setActive(true),
    stop: () => {
      setActive(false)
      clear()
    },
    toggle,
    add,
    remove: (ids) => setPhotos((old) => old.filter(({ id }) => !ids.includes(id))),
    clear,
  }
}
