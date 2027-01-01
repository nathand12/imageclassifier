// The number of photos behind each filter of My photos.
// Asks again when `changed` does, for example when a photo has been identified.

import { useEffect, useState } from 'react'
import { fetchPhotoCounts } from '../api/photos'
import type { PhotoCounts } from '../types/api'

export function usePhotoCounts(changed: unknown): PhotoCounts | null {
  const [counts, setCounts] = useState<PhotoCounts | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchPhotoCounts(controller.signal)
      .then(setCounts)
      .catch(() => {
        // Cancelled or failed: the page works without the numbers.
      })
    return () => controller.abort()
  }, [changed])
  return counts
}
