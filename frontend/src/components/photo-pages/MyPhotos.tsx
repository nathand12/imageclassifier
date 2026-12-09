// /photos. Neutral colors; the color dot is the only bird color.
// Needs nothing from App: the filter lives in the address (?show=review), the data comes from usePhotos.
import { useSearchParams } from 'react-router'
import { usePhotos } from '../../hooks/usePhotos'
import { toPhotoCardView } from '../../lib/toPhotoView'
import type { PhotoShow } from '../../types/api'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { PillButton } from '../ui/PillButton'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import styles from './MyPhotos.module.css'
import { PhotoFilterPills } from './PhotoFilterPills'
import { PhotoGridCard } from './PhotoGridCard'

export type Props = Record<string, never>

const SHOWS: PhotoShow[] = ['all', 'review', 'spotted', 'nobird']

// An unknown ?show= value means "all".
function readShow(value: string | null): PhotoShow {
  return SHOWS.find((show) => show === value) ?? 'all'
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function MyPhotos(_props: Props) {
  const [params, setParams] = useSearchParams()
  const show = readShow(params.get('show'))
  const photos = usePhotos(show)

  function chooseShow(next: PhotoShow) {
    setParams(next === 'all' ? {} : { show: next })
  }

  const loaded = photos.status !== 'loading'
  const title = loaded ? `My photos · ${photos.total}` : 'My photos'
  const empty = photos.status === 'ready' && photos.items.length === 0

  return (
    <div className={styles.page}>
      <HeaderStrip title={title} documentTitle="My photos" />
      {!(empty && show === 'all') && <PhotoFilterPills show={show} onChange={chooseShow} />}

      {photos.status === 'loading' && <PlaceholderBlocks variant="grid" count={8} />}

      {photos.status === 'error' && photos.items.length === 0 && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: photos.retry }}
        />
      )}

      {empty && show === 'all' && (
        <PageMessage
          title="No photos yet."
          link={{ to: '/identify', label: 'Identify your first bird.' }}
        />
      )}
      {empty && show !== 'all' && (
        <PageMessage
          title="Nothing here."
          action={{ label: 'Show all', onClick: () => chooseShow('all') }}
        />
      )}

      {photos.items.length > 0 && (
        <ul className={styles.grid}>
          {photos.items.map(toPhotoCardView).map((photo) => (
            <li key={photo.id}>
              <PhotoGridCard photo={photo} />
            </li>
          ))}
        </ul>
      )}

      {photos.status === 'error' && photos.items.length > 0 && (
        <PageMessage
          title="More photos didn't load."
          action={{ label: 'Try again', onClick: photos.retry }}
        />
      )}
      {photos.hasMore && (
        <div className={styles.more}>
          <PillButton onClick={photos.loadMore} disabled={photos.loadingMore}>
            {photos.loadingMore ? 'Loading…' : 'Load more'}
          </PillButton>
        </div>
      )}
      <LiveRegion message={photos.status === 'loading' ? 'Loading your photos.' : ''} />
    </div>
  )
}
