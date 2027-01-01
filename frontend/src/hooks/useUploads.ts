// When the user's photos were uploaded, for the filter on My photos. Asks again when `changed`
// does. Keeps the last answer when that fails: the page works without it.

import { useEffect, useState } from 'react'
import { listUploads } from '../api/photos'
import type { UploadBatch } from '../types/api'

export function useUploads(changed: unknown): UploadBatch[] {
  const [uploads, setUploads] = useState<UploadBatch[]>([])
  useEffect(() => {
    const controller = new AbortController()
    listUploads(controller.signal)
      .then(setUploads)
      .catch(() => {})
    return () => controller.abort()
  }, [changed])
  return uploads
}
