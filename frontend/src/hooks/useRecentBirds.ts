// The last birds opened, newest first, at most 30, saved in the browser.

import { useCallback, useState } from 'react'
import { MAX_RECENT, loadRecent, saveRecent } from '../lib/storage'
import type { RecentBird } from '../types/view'

export function useRecentBirds(): {
  recent: RecentBird[]
  remember: (bird: RecentBird) => void
} {
  const [recent, setRecent] = useState<RecentBird[]>(loadRecent)

  const remember = useCallback((bird: RecentBird) => {
    setRecent((previous) => {
      const first = previous[0]
      // Already first and unchanged: keep the same list so nothing re-renders.
      if (first && first.id === bird.id && first.name === bird.name && first.pop === bird.pop) {
        return previous
      }
      const next = [bird, ...previous.filter((b) => b.id !== bird.id)].slice(0, MAX_RECENT)
      saveRecent(next)
      return next
    })
  }, [])

  return { recent, remember }
}
