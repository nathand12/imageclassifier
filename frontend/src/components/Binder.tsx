import { useRef, type CSSProperties, type ReactNode } from 'react'
import { usePageScroll } from '../hooks/usePageScroll'
import { usePreferences } from '../lib/preferences'
import styles from './Binder.module.css'
import { Splitter } from './Splitter'

type Props = {
  dashboard: ReactNode // the left page
  topTabs: ReactNode
  sideTabs: ReactNode | null // null hides them (signed out, or no recent birds)
  children: ReactNode // the right page: whatever the route shows
}

// A book that fills the window: a bar with the top tabs, the two pages, and
// a strip on the right with the ribbons of the recent birds. The pages scroll, each on its own.
export function Binder({ dashboard, topTabs, sideTabs, children }: Props) {
  const rightPage = useRef<HTMLElement>(null)
  const { sidebarWidth } = usePreferences()

  usePageScroll(rightPage)

  return (
    <div className={styles.window}>
      <div className={`${styles.book} ${sideTabs ? '' : styles.noSide}`}>
        <div className={styles.top}>{topTabs}</div>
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
      </div>
      <div className={styles.rim} />
    </div>
  )
}
