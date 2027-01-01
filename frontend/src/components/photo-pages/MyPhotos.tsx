// /photos. Neutral colors; the color dots are the only bird colors.
// The search lives in the address (?q=cardinal&sort=newest&page=2), so the
// back button and a bookmark bring it back, and the data comes from usePhotos.
import { useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../../api/http'
import { listAllPhotos } from '../../api/photos'
import type { ListPlace } from '../../hooks/useNeighbors'
import { usePhotos } from '../../hooks/usePhotos'
import { usePhotoCounts } from '../../hooks/usePhotoCounts'
import { useReviewCounts } from '../../hooks/useReviewCounts'
import { usePhotoSelection } from '../../hooks/usePhotoSelection'
import { usePhotoSpecies } from '../../hooks/usePhotoSpecies'
import { useSlides } from '../../hooks/useSlides'
import { useUploads } from '../../hooks/useUploads'
import { deletePhotos } from '../../lib/deletePhotos'
import { largestPicture } from '../../lib/photoSource'
import { toPhotoCardView } from '../../lib/toPhotoView'
import { readPeriod } from '../../lib/uploadTime'
import type { PhotoShow, PhotoSort, PhotoSummary } from '../../types/api'
import { BadgeButton } from '../ui/BadgeButton'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { Pager } from '../ui/Pager'
import { PillButton } from '../ui/PillButton'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import styles from './MyPhotos.module.css'
import { PhotoFilterPills } from './PhotoFilterPills'
import { PhotoGridCard } from './PhotoGridCard'
import { PhotoSearchBar } from './PhotoSearchBar'
import { PhotoSlide } from './PhotoSlide'
import { SelectionBar } from './SelectionBar'

export type Props = {
  onSightingsChanged: () => void // photos were deleted or grouped: App reloads the sightings
}

const SHOWS: PhotoShow[] = ['all', 'review', 'spotted', 'nobird']
const PAGE_SIZE = 50
const SORTS: PhotoSort[] = ['uploaded', 'newest', 'oldest', 'place']

// An unknown value in the address means the first choice.
function read<T extends string>(choices: T[], value: string | null): T {
  return choices.find((choice) => choice === value) ?? choices[0]
}

export function MyPhotos({ onSightingsChanged }: Props) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const show = read(SHOWS, params.get('show'))
  const sort = read(SORTS, params.get('sort'))
  const species = params.get('species') || null
  const q = params.get('q') ?? ''
  const uploaded = readPeriod(params.get('uploaded'))
  const filter = { show, species, q, sort, uploaded, grouped: true }
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const photos = usePhotos({ ...filter, page }, PAGE_SIZE)
  const counts = usePhotoCounts(photos.items)
  const toReview = useReviewCounts(photos.items)?.to_review ?? 0
  const allSpecies = usePhotoSpecies(photos.items)
  const uploads = useUploads(photos.items)
  const selection = usePhotoSelection(photos.items)
  const pages = Math.ceil(photos.total / PAGE_SIZE)
  const slides = useSlides({
    items: photos.items,
    loading: photos.status === 'loading',
    page,
    pages,
    onPage: (next) => change('page', String(next), true),
  })

  // Changes one part of the search and keeps the others. An empty value leaves the address.
  // Another search starts at page 1.
  function change(
    name: 'show' | 'species' | 'uploaded' | 'q' | 'sort' | 'page',
    value: string | null,
    replace = name === 'q',
  ) {
    const next = new URLSearchParams(params)
    if (value && !(name === 'page' && value === '1')) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    // Nothing that is out of view may be picked, except on another page of the same photos.
    if (name !== 'page' && name !== 'sort') selection.clear()
    setParams(next, { replace }) // not one history entry per typed word
  }

  const placeOf = (index: number): ListPlace => ({
    filter,
    at: (page - 1) * PAGE_SIZE + index + 1,
  })

  async function changed() {
    await photos.reload()
    onSightingsChanged()
  }

  // Answers why it failed.
  async function remove(
    chosen: PhotoSummary[],
    onProgress?: (done: number) => void,
  ): Promise<string | null> {
    const { deleted, error } = await deletePhotos(chosen, onProgress)
    selection.remove(deleted)
    // Of a group, another photo takes the place of the one that is gone.
    const isGone = ({ id, group_id, group_size }: PhotoSummary) =>
      deleted.includes(id) &&
      (group_size === 1 || chosen.filter((p) => p.group_id === group_id).length === group_size)
    const pageIsEmpty = photos.items.every(isGone)
    if (pageIsEmpty && page > 1) {
      if (slides.current) slides.previous?.()
      else change('page', String(page - 1), true)
      onSightingsChanged()
    } else if (deleted.length > 0) await changed()
    return error ? errorMessage(error, "That didn't delete. Try again.") : null
  }

  // The keyboard goes on at the photo that was on screen last.
  function closeSlide() {
    const id = slides.current?.id
    slides.close()
    document.getElementById(`photo-${id}`)?.focus()
  }

  const slide = slides.current && toPhotoCardView(slides.current, { species, q })
  const slidePlace = placeOf(slides.index ?? 0)
  // The pictures next to it are loaded before they are needed.
  const near = [1, -1].flatMap((by) => photos.items[(slides.index ?? NaN) + by] ?? [])

  const filtered = show !== 'all' || species !== null || uploaded !== null || q !== ''
  const loaded = photos.status !== 'loading'
  const title = loaded ? `My photos · ${photos.total}` : 'My photos'
  const empty = photos.status === 'ready' && photos.total === 0
  const beyond = photos.status === 'ready' && photos.total > 0 && photos.items.length === 0

  return (
    <div className={styles.page}>
      <HeaderStrip title={title} documentTitle="My photos" />
      {!(empty && !filtered) && (
        <>
          {toReview > 0 && (
            <div className={styles.review}>
              <BadgeButton color="slate" onClick={() => navigate('/review')}>
                {toReview === 1 ? 'REVIEW 1 BIRD.' : `REVIEW ${toReview} BIRDS.`}
              </BadgeButton>
              <p className={styles.hint}>Yes or no, one bird after the other.</p>
            </div>
          )}
          <PhotoSearchBar
            q={q}
            species={species}
            sort={sort}
            allSpecies={allSpecies}
            uploaded={uploaded}
            uploads={uploads}
            onUploaded={(period) => change('uploaded', period)}
            onSearch={(text) => change('q', text)}
            onSpecies={(id) => change('species', id)}
            onSort={(next) => change('sort', next === SORTS[0] ? null : next)}
          />
          <PhotoFilterPills
            show={show}
            counts={counts}
            onChange={(next) => change('show', next === 'all' ? null : next)}
          />
          {!selection.active && (
            <div className={styles.actions}>
              <PillButton onClick={selection.start}>Select photos</PillButton>
              <PillButton onClick={() => void navigate('/photos/groups')}>
                Photo groups
                {!!counts?.suggestions && (
                  <span className={styles.toCheck}>{counts.suggestions} to check</span>
                )}
              </PillButton>
            </div>
          )}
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
            .map((photo, index) => (
              <li key={photo.id} className={photo.groupSize > 1 ? styles.stack : ''}>
                <PhotoGridCard
                  photo={photo}
                  place={placeOf(index)}
                  onEnlarge={() => slides.open(index)}
                  picking={selection.active}
                  picked={selection.has(photo.id)}
                  onPick={(range) => selection.toggle(photos.items[index], range)}
                />
              </li>
            ))}
        </ul>
      )}

      <Pager page={page} pages={pages} onPage={(next) => change('page', String(next))} />
      {selection.active && (
        <SelectionBar
          selection={selection}
          onPage={photos.items}
          total={photos.total}
          loadAll={() => listAllPhotos(filter)}
          uploaded={uploaded}
          onDelete={remove}
          onGrouped={changed}
        />
      )}
      {slide && (
        <PhotoSlide
          photo={slide}
          steps={{
            what: 'photo',
            position: slides.index === null ? undefined : `${slidePlace.at} of ${photos.total}`,
            previous: slides.previous,
            next: slides.next,
            ahead: near.map((p) => largestPicture(p.id, p.linked_sha256 ?? null).src),
          }}
          place={slidePlace}
          selected={selection.has(slide.id)}
          onSelect={() => slides.current && selection.toggle(slides.current)}
          onDelete={async () => (slides.current ? remove([slides.current]) : null)}
          onClose={closeSlide}
        />
      )}
      <LiveRegion message={photos.status === 'loading' ? 'Loading your photos.' : ''} />
    </div>
  )
}
