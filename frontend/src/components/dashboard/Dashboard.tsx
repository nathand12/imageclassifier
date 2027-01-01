import { Link, useLocation } from 'react-router'
import type { User } from '../../types/api'
import type { Sightings } from '../../types/view'
import { DailyBirdCard } from './DailyBirdCard'
import { LastSpotted } from './LastSpotted'
import { SearchBox } from './SearchBox'
import { ProgressNote } from './ProgressNote'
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
  if (pathname === '/') return 'PICK A STATE TO SEE THE BIRDS THAT LIVE THERE.'
  if (pathname.startsWith('/birds/')) return 'SPOTTED THIS ONE? LOG IT ON THE PAGE.'
  if (pathname === '/identify') return 'DROP ONE PHOTO, OR A WHOLE FOLDER.'
  if (pathname === '/photos') return 'LOOKING FOR ONE BIRD? SEARCH BY ITS NAME.'
  if (pathname === '/review') return 'ARROWS: RIGHT YES, LEFT NO, DOWN NOT SURE, UP UNDO.'
  if (pathname.startsWith('/photos/')) return 'RIGHT BIRD? CONFIRM IT. WRONG? CORRECT IT.'
  if (pathname === '/spotted') return 'CLICK A FAMILY TO SEE ITS BIRDS.'
  if (pathname === '/sightings') return 'EVERY BIRD YOU HAVE LOGGED SO FAR.'
  if (pathname === '/settings') return 'CHANGES ARE SAVED RIGHT AWAY.'
  return 'SNAP A BIRD, IDENTIFY IT, LOG EVERY SIGHTING.'
}

const TODAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

// The left page. Always neutral: it never uses bird colors. Search, the bird of the day and
// the birds seen last, with a hint for the page that is open.
export function Dashboard({
  user,
  sightings = {},
  totalBirds = null,
  unfinishedUploads = 0,
  onLogout,
}: Props) {
  const { pathname } = useLocation()
  return (
    <div className={styles.dashboard}>
      <header>
        <p className={styles.today}>{TODAY.format(new Date())}</p>
        <p className={styles.title}>Bird Classifier</p>
        {user && <ProgressNote spotted={Object.keys(sightings).length} total={totalBirds} />}
      </header>

      {user && (
        <>
          <SearchBox />
          <DailyBirdCard />
          <LastSpotted sightings={sightings} />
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
