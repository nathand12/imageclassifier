import { Link, useLocation } from 'react-router'
import styles from './BottomTabs.module.css'

type Props = {
  disabled: boolean // true when signed out
  fieldNotesId: string | null // the most recent bird; null disables FIELD NOTES
}

type Tab = { label: string; to: string | null; active: boolean }

// The five tabs under the binder. The active one is dark and taller.
export function BottomTabs({ disabled, fieldNotesId }: Props) {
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
  ]

  return (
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
  )
}
