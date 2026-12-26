import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { useElementHeight } from '../hooks/useElementHeight'
import { arrangeTabs, pickTabs } from '../lib/pickTabs'
import { stackTabs } from '../lib/stackTabs'
import { truncate } from '../lib/format'
import type { RecentBird } from '../types/view'
import styles from './SideTabs.module.css'

type Props = {
  recent: RecentBird[] // the birds opened most recently, newest first
  openId: string | null // the bird whose page is open, if any
  openPop: string | null // that bird's pop shade once loaded; null keeps its tab neutral
  onClear: () => void // empties the list
}

const HEX = /^#[0-9a-f]{3,8}$/i

// Tabs on the right edge of the paper: the birds opened most recently, 30 at most. The newest get
// full tabs, as many as fit the height; the older ones go in a stack of slivers at the
// bottom, and a sliver slides out with the bird's name when pointed at or focused.
// Both groups are in alphabetical order.
// Under 760 px they all become one row of pills below the paper (CSS only).
export function SideTabs({ recent, openId, openPop, onClear }: Props) {
  const [listRef, height] = useElementHeight<HTMLUListElement>()

  // Tabs glide to a new place when the window or the list changes, but not on the first
  // layout: the switch goes on two frames after the list first appears.
  const [glide, setGlide] = useState(false)
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setGlide(true))
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  // The open bird counts as the newest, so it is always a full tab.
  const newestFirst = pickTabs(recent, openId)
  const layout = stackTabs(newestFirst.length, height)
  const tabs = arrangeTabs(newestFirst, layout.full)

  return (
    <div className={styles.wrap}>
      {recent.length > 0 && (
        <button
          type="button"
          className={styles.clear}
          onClick={onClear}
          aria-label="Clear recent birds"
          title="Clear recent birds"
        >
          Clear
        </button>
      )}
      <nav aria-label="Recent birds" className={styles.nav}>
        <ul
          ref={listRef}
          className={`${styles.list} ${glide ? styles.glide : ''}`}
          style={{ '--step': `${layout.step}px` } as CSSProperties}
        >
          {tabs.map((tab, i) => {
            const isOpen = tab.id === openId
            const stacked = i >= layout.full
            return (
              <li
                key={tab.id}
                className={`${styles.item} ${stacked ? styles.stacked : ''}`}
                data-stacked={stacked || undefined}
                style={
                  {
                    '--y': `${layout.offsets[i]}px`,
                    '--pop': HEX.test(tab.pop) ? tab.pop : undefined, // tints the sliver
                  } as CSSProperties
                }
              >
                <Link
                  to={`/birds/${tab.id}`}
                  aria-label={tab.name}
                  aria-current={isOpen ? 'page' : undefined}
                  className={`${styles.tab} ${isOpen ? styles.open : ''}`}
                  style={isOpen && openPop ? { backgroundColor: openPop } : undefined}
                >
                  <span className={styles.name}>{truncate(tab.name, 14)}</span>
                  {/* The name that pops out of a sliver. The link's aria-label already says it. */}
                  {stacked && (
                    <span className={styles.label} aria-hidden="true">
                      {tab.name}
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
