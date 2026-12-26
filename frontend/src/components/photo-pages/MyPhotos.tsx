// /photos. Neutral colors; the color dots are the only bird colors.
// Needs nothing from App: the search lives in the address (?q=cardinal&sort=newest&page=2), so the
// back button and a bookmark bring it back, and the data comes from usePhotos.
import { useNavigate, useSearchParams } from 'react-router'
import { usePhotos } from '../../hooks/usePhotos'
import { usePhotoCounts } from '../../hooks/usePhotoCounts'
import { usePhotoSpecies } from '../../hooks/usePhotoSpecies'
import { toPhotoCardView } from '../../lib/toPhotoView'
import type { PhotoShow, PhotoSort } from '../../types/api'
import { BadgeButton } from '../ui/BadgeButton'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { Pager } from '../ui/Pager'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import styles from './MyPhotos.module.css'
import { PhotoFilterPills } from './PhotoFilterPills'
import { PhotoGridCard } from './PhotoGridCard'
import { PhotoSearchBar } from './PhotoSearchBar'

export type Props = Record<string, never>

const SHOWS: PhotoShow[] = ['all', 'review', 'spotted', 'nobird']
const PAGE_SIZE = 48
const SORTS: PhotoSort[] = ['uploaded', 'newest', 'oldest', 'place']

// An unknown value in the address means the first choice.
function read<T extends string>(choices: T[], value: string | null): T {
  return choices.find((choice) => choice === value) ?? choices[0]
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function MyPhotos(_props: Props) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const show = read(SHOWS, params.get('show'))
  const sort = read(SORTS, params.get('sort'))
  const species = params.get('species') || null
  const q = params.get('q') ?? ''
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const photos = usePhotos({ show, species, q, sort, page }, PAGE_SIZE)
  const counts = usePhotoCounts(photos.items)
  const allSpecies = usePhotoSpecies()

  // Changes one part of the search and keeps the others. An empty value leaves the address.
  // Another search starts at page 1.
  function change(name: 'show' | 'species' | 'q' | 'sort' | 'page', value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    setParams(next, { replace: name === 'q' }) // not one history entry per typed word
  }

  const filtered = show !== 'all' || species !== null || q !== ''
  const loaded = photos.status !== 'loading'
  const title = loaded ? `My photos · ${photos.total}` : 'My photos'
  const empty = photos.status === 'ready' && photos.total === 0
  const beyond = photos.status === 'ready' && photos.total > 0 && photos.items.length === 0
  const waiting = counts?.birds ?? 0

  return (
    <div className={styles.page}>
      <HeaderStrip title={title} documentTitle="My photos" />
      {!(empty && !filtered) && (
        <>
          {waiting > 0 && (
            <div className={styles.review}>
              <BadgeButton color="slate" onClick={() => navigate('/review')}>
                {waiting === 1 ? 'REVIEW 1 BIRD.' : `REVIEW ${waiting} BIRDS.`}
              </BadgeButton>
              <p className={styles.hint}>Yes or no, one bird after the other.</p>
            </div>
          )}
          <PhotoSearchBar
            q={q}
            species={species}
            sort={sort}
            allSpecies={allSpecies}
            onSearch={(text) => change('q', text)}
            onSpecies={(id) => change('species', id)}
            onSort={(next) => change('sort', next === SORTS[0] ? null : next)}
          />
          <PhotoFilterPills
            show={show}
            counts={counts}
            onChange={(next) => change('show', next === 'all' ? null : next)}
          />
        </>
      )}

      {photos.status === 'loading' && <PlaceholderBlocks variant="grid" count={8} />}

      {photos.status === 'error' && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: photos.retry }}
        />
      )}

      {empty && !filtered && (
        <PageMessage
          title="No photos yet."
          link={{ to: '/identify', label: 'Identify your first bird.' }}
        />
      )}
      {empty && filtered && (
        <PageMessage
          title={q ? `No photos match “${q}”.` : 'Nothing here.'}
          action={{ label: 'Show all', onClick: () => setParams({}) }}
        />
      )}

      {beyond && (
        <PageMessage
          title="There are no more photos on this page."
          action={{ label: 'First page', onClick: () => change('page', null) }}
        />
      )}

      {photos.items.length > 0 && (
        <ul className={styles.grid}>
          {photos.items
            .map((photo) => toPhotoCardView(photo, { species, q }))
            .map((photo) => (
              <li key={photo.id}>
                <PhotoGridCard photo={photo} />
              </li>
            ))}
        </ul>
      )}

      <Pager
        page={page}
        pages={Math.ceil(photos.total / PAGE_SIZE)}
        onPage={(next) => change('page', next > 1 ? String(next) : null)}
      />
      <LiveRegion message={photos.status === 'loading' ? 'Loading your photos.' : ''} />
    </div>
  )
}
