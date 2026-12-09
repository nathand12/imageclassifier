import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import styles from './Binder.module.css'

type Props = {
  coverColor: string | null // the open bird's `deep` shade; null = neutral slate
  dashboard: ReactNode // the left page
  sideTabs: ReactNode | null // null hides them (signed out)
  bottomTabs: ReactNode
  children: ReactNode // the right page: whatever the route shows
}

// The binder: a dark rounded cover around cream paper with two pages and a dashed divider,
// on a warm grey page. The cover takes the bird's color and fades (300 ms, off under reduced motion).
// On wide screens the binder is as tall as the window and each page scrolls inside the paper.
export function Binder({ coverColor, dashboard, sideTabs, bottomTabs, children }: Props) {
  const { pathname } = useLocation()
  const rightPage = useRef<HTMLElement>(null)

  // A new route starts at the top of the right page. (This runs before the frame moves
  // focus to the page's heading, which is at the top, so focusing it scrolls nothing.)
  useLayoutEffect(() => {
    if (rightPage.current) rightPage.current.scrollTop = 0
  }, [pathname])

  return (
    <div className={styles.shell}>
      <div className={styles.wrap}>
        <div className={styles.book}>
          <div
            className={styles.cover}
            style={coverColor ? { backgroundColor: coverColor } : undefined}
          >
            <div className={styles.paper}>
              <aside className={styles.left} aria-label="Dashboard">
                {dashboard}
              </aside>
              <main ref={rightPage} className={`${styles.right} dot-grid`}>
                {children}
              </main>
            </div>
          </div>
          {/* Outside the cover: beside it on wide screens, a row of pills below it on phones. */}
          {sideTabs && <div className={styles.sideSlot}>{sideTabs}</div>}
        </div>
        {bottomTabs}
      </div>
    </div>
  )
}
