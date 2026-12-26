// The one photo on the Identify page: chosen, then uploaded with "IDENTIFY IT.".
// SignedInApp owns it, so the upload keeps going (and the choice stays) while other pages
// are open. It has a queue of its own: it does not wait behind a folder upload, and it does
// not start a stopped one again.

import { useCallback, useEffect, useState } from 'react'
import type { Photo } from '../types/api'
import { useUploadQueue } from './useUploadQueue'

// The chosen file and the address of its preview picture, kept together.
type Chosen = { file: File; previewUrl: string }

export type SingleUpload = {
  file: File | null
  previewUrl: string | null
  busy: boolean // the upload is on its way
  photo: Photo | null // the backend's answer, once done
  error: string | null // why the upload failed; the file stays, so a retry is one click
  duplicateOf: number | null // the user already has this photo: its id
  choose: (file: File) => void
  start: (place: string | null) => void
  keepBoth: () => void // saves the duplicate all the same
  reset: () => void // back to nothing chosen
}

export function useSingleUpload(): SingleUpload {
  const { items, running, add, clear, keepBoth } = useUploadQueue()
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const item = items[0] ?? null

  // A preview address keeps its picture in memory until it is revoked: do that when it is
  // replaced and when the user signs out.
  const previewUrl = chosen?.previewUrl ?? null
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const reset = useCallback(() => {
    clear()
    setChosen(null)
  }, [clear])

  return {
    file: chosen?.file ?? null,
    previewUrl,
    busy: running,
    photo: item?.photo ?? null,
    error: item?.error ?? null,
    duplicateOf: item?.duplicateOf ?? null,
    choose(file) {
      clear() // the error of the previous photo
      setChosen({ file, previewUrl: URL.createObjectURL(file) })
    },
    start(place) {
      if (!chosen || running) return
      clear() // a failed try, so the same file can go again
      add([chosen.file], place)
    },
    keepBoth() {
      if (item) keepBoth(item.id)
    },
    reset,
  }
}
