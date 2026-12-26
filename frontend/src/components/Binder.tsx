import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { usePreferences } from '../lib/preferences'
import styles from './Binder.module.css'
import { Splitter } from './Splitter'

type Props = {
  coverColor: string | null // the open bird's `deep` shade; null = neutral slate
  dashboard: ReactNode // the left page
  sideTabs: ReactNode | null // null hides them (signed out)
  bottomTabs: ReactNode
  children: ReactNode // the right page: whatever the route shows
}

// The binder fills the window. Its cover is the frame around the paper: the side tabs and the
// bottom tabs lie on it, and it takes the bird's color. The two pages scroll, each on its own.
export function Binder({ coverColor, dashboard, sideTabs, bottomTabs, children }: Props) {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const page = params.get('page')
  const rightPage = useRef<HTMLElement>(null)
  const { sidebarWidth } = usePreferences()

  // A new route, or a new page of a list, starts at the top. (This runs before the frame moves
  // focus to the page's heading, which is at the top, so focusing it scrolls nothing.)
  useLayoutEffect(() => {
    if (rightPage.current) rightPage.current.scrollTop = 0
  }, [pathname, page])

  return (
    <div
      className={`${styles.cover} ${sideTabs ? '' : styles.noSide}`}
      style={coverColor ? { backgroundColor: coverColor } : undefined}
    >
      <div
        className={`${styles.paper} ${sidebarWidth === 0 ? styles.folded : ''}`}
        style={{ '--sidebar': `${sidebarWidth}px` } as CSSProperties}
      >
        <aside className={styles.left} aria-label="Dashboard">
          {dashboard}
        </aside>
        <Splitter />
        <main ref={rightPage} className={`${styles.right} dot-grid`}>
          {children}
        </main>
      </div>
      {sideTabs && <div className={styles.side}>{sideTabs}</div>}
      <div className={styles.bottom}>{bottomTabs}</div>
    </div>
  )
}
