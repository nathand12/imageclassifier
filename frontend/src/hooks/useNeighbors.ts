// The photos before and after one photo, in the order of the list it was opened from.

import { useEffect, useState } from 'react'
import { listPhotos } from '../api/photos'
import type { PhotoSummary } from '../types/api'
import type { PhotoFilter } from './usePhotos'

// A place in a list of photos. Links to a photo carry it in the state of the address.
export type ListPlace = {
  filter: Omit<PhotoFilter, 'page'>
  at: number // 1 is the first photo of the list
}

export type Neighbors = { previous: PhotoSummary | null; next: PhotoSummary | null; total: number }

export function useNeighbors(list: ListPlace | null): Neighbors | null {
  const key = list && JSON.stringify(list)
  const [found, setFound] = useState<{ key: string; neighbors: Neighbors } | null>(null)

  useEffect(() => {
    if (!key) return
    const { filter, at } = JSON.parse(key) as ListPlace
    const controller = new AbortController()
    const photoAt = (page: number) =>
      listPhotos({ ...filter, limit: 1, page }, controller.signal).then((answer) => ({
        photo: answer.items[0] ?? null,
        total: answer.total,
      }))
    Promise.all([at > 1 ? photoAt(at - 1) : null, photoAt(at + 1)])
      .then(([before, after]) =>
        setFound({
          key,
          neighbors: { previous: before?.photo ?? null, next: after.photo, total: after.total },
        }),
      )
      .catch(() => {
        // Cancelled or failed: the page works without the way to other photos.
      })
    return () => controller.abort()
  }, [key])

  return found && found.key === key ? found.neighbors : null
}
