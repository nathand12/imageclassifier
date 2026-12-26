// The last birds opened, newest first, as many as the settings allow, saved in the browser.

import { useCallback, useState } from 'react'
import { usePreferences } from '../lib/preferences'
import { clearRecent, loadRecent, saveRecent } from '../lib/storage'
import type { RecentBird } from '../types/view'

export function useRecentBirds(): {
  recent: RecentBird[]
  remember: (bird: RecentBird) => void
  clear: () => void
} {
  const [recent, setRecent] = useState<RecentBird[]>(loadRecent)
  const { recentLimit } = usePreferences()

  const remember = useCallback(
    (bird: RecentBird) => {
      setRecent((previous) => {
        const first = previous[0]
        // Already first and unchanged: keep the same list so nothing re-renders.
        if (first && first.id === bird.id && first.name === bird.name && first.pop === bird.pop) {
          return previous
        }
        const next = [bird, ...previous.filter((b) => b.id !== bird.id)].slice(0, recentLimit)
        saveRecent(next)
        return next
      })
    },
    [recentLimit],
  )

  const clear = useCallback(() => {
    clearRecent()
    setRecent([])
  }, [])

  return { recent: recent.slice(0, recentLimit), remember, clear }
}
