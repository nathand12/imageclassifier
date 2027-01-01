// The number of birds in each tab of the review page.
// Asks again when `changed` does, for example when a photo was identified.

import { useEffect, useState } from 'react'
import { fetchReviewCounts } from '../api/photos'
import type { ReviewCounts } from '../types/api'

export function useReviewCounts(changed: unknown): ReviewCounts | null {
  const [counts, setCounts] = useState<ReviewCounts | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchReviewCounts(controller.signal)
      .then(setCounts)
      .catch(() => {
        // Cancelled or failed: the page works without the numbers.
      })
    return () => controller.abort()
  }, [changed])
  return counts
}
