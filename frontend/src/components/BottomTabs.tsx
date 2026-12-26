import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import styles from './BottomTabs.module.css'

type Props = {
  disabled: boolean // true when signed out
  fieldNotesId: string | null // the most recent bird; null disables FIELD NOTES
  children?: ReactNode // shown at the end of the row
}

type Tab = { label: string; to: string | null; active: boolean }

// The tabs on the cover, under the paper. The active one looks like a piece of the paper.
export function BottomTabs({ disabled, fieldNotesId, children }: Props) {
  const { pathname } = useLocation()
  const tabs: Tab[] = [
    { label: 'IDENTIFY', to: '/identify', active: pathname === '/identify' },
    { label: 'MY PHOTOS', to: '/photos', active: pathname.startsWith('/photos') },
    { label: 'BROWSE', to: '/', active: pathname === '/' },
    {
      label: 'FIELD NOTES',
      to: fieldNotesId ? `/birds/${fieldNotesId}` : null,
      active: pathname.startsWith('/birds/'),
    },
    { label: 'MY SIGHTINGS', to: '/sightings', active: pathname === '/sightings' },
    { label: 'SETTINGS', to: '/settings', active: pathname === '/settings' },
  ]

  return (
    <div className={styles.row}>
      <nav aria-label="Sections" className={styles.nav}>
        <ul className={styles.list}>
          {tabs.map((tab) => (
            <li key={tab.label}>
              {disabled || tab.to === null ? (
                // Not a link: nothing to go to yet.
                <span className={`${styles.tab} ${styles.disabled}`} aria-disabled="true">
                  {tab.label}
                </span>
              ) : (
                <Link
                  to={tab.to}
                  aria-current={tab.active ? 'page' : undefined}
                  className={`${styles.tab} ${tab.active ? styles.active : ''}`}
                >
                  {tab.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  )
}
