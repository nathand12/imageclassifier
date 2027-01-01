// Which item of a list is open in the whole window, and the way to the ones before and after it.
// The order is the order of the list. At the end of a page the next page is loaded; until it is
// there, the last item stays on screen.

import { useState } from 'react'

type List<T> = {
  items: T[] // of the page on screen
  loading?: boolean
  page?: number // 1 is the first
  pages?: number
  onPage?: (page: number) => void
}

// index -1 is the last item of the page
type Open<T> = { page: number; index: number; item: T }

export type Slides<T> = {
  current: T | null // null: nothing is open
  index: number | null // of `current` in `items`; null while the next page loads
  open: (index: number) => void
  close: () => void
  previous: (() => void) | null // null: `current` is the first of all
  next: (() => void) | null
}

export function useSlides<T>(list: List<T>): Slides<T> {
  const { items, loading = false, page = 1, pages = 1, onPage } = list
  const [at, setAt] = useState<Open<T> | null>(null)

  const here = at !== null && at.page === page && !loading
  // Nothing is left on this page: every item was deleted, or it did not load.
  if (here && items.length === 0) setAt(null)

  // After a delete the next item has the same index, except at the end.
  const last = items.length - 1
  const index = here && last >= 0 ? (at.index < 0 ? last : Math.min(at.index, last)) : null
  const current = index === null ? (at?.item ?? null) : items[index]

  function go(to: number, toPage: number) {
    if (current === null) return
    setAt({ page: toPage, index: to, item: current })
    if (toPage !== page) onPage?.(toPage)
  }
  const wait = () => {} // the next page is on its way

  let previous: Slides<T>['previous'] = null
  let next: Slides<T>['next'] = null
  if (at !== null && index === null) {
    previous = wait
    next = wait
  } else if (index !== null) {
    if (index > 0) previous = () => go(index - 1, page)
    else if (page > 1) previous = () => go(-1, page - 1)
    if (index < last) next = () => go(index + 1, page)
    else if (page < pages) next = () => go(0, page + 1)
  }

  return {
    current,
    index,
    open: (i) => setAt({ page, index: i, item: items[i] }),
    close: () => setAt(null),
    previous,
    next,
  }
}
