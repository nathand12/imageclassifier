import { Link, useLocation } from 'react-router'
import styles from './TopTabs.module.css'
import { WindowButtons } from './WindowButtons'

type Props = {
  disabled: boolean // true when signed out
  waiting?: number // birds that wait for a review, or for a name after "No" or "Not sure"
}

type Tab = { label: string; to: string; active: boolean; count?: number }

// The tabs in the bar above the paper. The active one is a piece of the paper.
// In the desktop app this row is also the title bar: its empty part moves the window.
export function TopTabs({ disabled, waiting = 0 }: Props) {
  const { pathname } = useLocation()
  const tabs: Tab[] = [
    { label: 'IDENTIFY', to: '/identify', active: pathname === '/identify' },
    { label: 'MY PHOTOS', to: '/photos', active: pathname.startsWith('/photos') },
    { label: 'REVIEW', to: '/review', active: pathname === '/review', count: waiting },
    // A bird's page belongs to Browse.
    { label: 'BROWSE', to: '/', active: pathname === '/' || pathname.startsWith('/birds/') },
    { label: 'SPOTTED', to: '/spotted', active: pathname === '/spotted' },
    { label: 'MY SIGHTINGS', to: '/sightings', active: pathname === '/sightings' },
    { label: 'SETTINGS', to: '/settings', active: pathname === '/settings' },
  ]

  return (
    <div className={styles.row}>
      <nav aria-label="Sections" className={styles.nav}>
        <ul className={styles.list}>
          {tabs.map((tab) => (
            <li key={tab.label}>
              {disabled ? (
                // Not a link: nothing to go to yet.
                <span className={`${styles.tab} ${styles.disabled}`} aria-disabled="true">
                  {tab.label}
                </span>
              ) : (
                <Link
                  to={tab.to}
                  aria-label={tab.count ? `${tab.label}, ${tab.count} to review` : undefined}
                  aria-current={tab.active ? 'page' : undefined}
                  className={`${styles.tab} ${tab.active ? styles.active : ''}`}
                >
                  {tab.label}
                  {!!tab.count && <span className={styles.count}>{tab.count}</span>}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
      <WindowButtons />
    </div>
  )
}
