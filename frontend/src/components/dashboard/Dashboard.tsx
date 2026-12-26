import { Link, useLocation } from 'react-router'
import type { User } from '../../types/api'
import type { Sightings } from '../../types/view'
import { ProgressNote } from './ProgressNote'
import { SearchBox } from './SearchBox'
import { HabitatFilter } from './HabitatFilter'
import { StickyNote } from './StickyNote'
import { LogOutRow } from './LogOutRow'
import styles from './Dashboard.module.css'

type Props = {
  user: User | null // null: signed out, only the title and the sticky note show
  sightings?: Sightings
  totalBirds?: number | null // birds in the guide; null while unknown
  unfinishedUploads?: number // photos that logging out would drop
  onLogout?: () => Promise<void>
}

// What the sticky note says on each page: a hint for the page that is open.
function noteFor(pathname: string): string {
  if (pathname === '/') return 'SEARCH BY NAME, OR PICK A HABITAT.'
  if (pathname.startsWith('/birds/')) return 'SPOTTED THIS ONE? LOG IT ON THE PAGE.'
  if (pathname === '/identify') return 'DROP ONE PHOTO, OR A WHOLE FOLDER.'
  if (pathname === '/photos') return 'CONFIRM A GUESS TO LOG THE SIGHTING.'
  if (pathname.startsWith('/photos/')) return 'RIGHT BIRD? CONFIRM IT. WRONG? CORRECT IT.'
  if (pathname === '/sightings') return 'EVERY BIRD YOU HAVE LOGGED SO FAR.'
  return 'SNAP A BIRD, IDENTIFY IT, LOG EVERY SIGHTING.'
}

// The left page. Always neutral: it never uses bird colors. It follows the page that is
// open: the habitat filter shows only on Browse (it filters that list and nothing else),
// and the sticky note gives a hint for the page.
export function Dashboard({
  user,
  sightings = {},
  totalBirds = null,
  unfinishedUploads = 0,
  onLogout,
}: Props) {
  const { pathname } = useLocation()
  const onBrowse = pathname === '/'
  return (
    <div className={styles.dashboard}>
      <header>
        <p className={styles.volume}>VOL. 1 · POCKET GUIDE</p>
        <p className={styles.title}>Common Wild Birds</p>
        <p className={styles.subtitle}>a field guide to forests, meadows &amp; wetlands</p>
      </header>

      {user && (
        <>
          <SearchBox />
          {onBrowse && <HabitatFilter />}
          <ProgressNote spotted={Object.keys(sightings).length} total={totalBirds} />
        </>
      )}

      <StickyNote>{user ? noteFor(pathname) : 'SIGN IN TO OPEN YOUR FIELD GUIDE.'}</StickyNote>

      {user && (
        <div className={styles.account}>
          <span>{user.username}</span>
          {onLogout && <LogOutRow unfinishedUploads={unfinishedUploads} onLogout={onLogout} />}
          <Link to="/about" className={styles.how}>
            How to use
          </Link>
        </div>
      )}
    </div>
  )
}
