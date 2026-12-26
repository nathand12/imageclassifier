// After a route change, move keyboard focus to the page's <h1>,
// unless the user is typing in a field (the search box changes the address while you type).

import { useEffect } from 'react'
import { useLocation } from 'react-router'

export function useFocusHeading(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    const active = document.activeElement
    const typing =
      active instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
    if (typing) return
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [pathname])
}
