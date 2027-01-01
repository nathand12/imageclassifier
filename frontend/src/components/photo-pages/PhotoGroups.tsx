// /photos/groups. Photos taken together: what the app would like to know first, then the groups.
//   ?group=12   only that group (a click on "6 photos together")
//   ?page=2
import { useNavigate, useSearchParams } from 'react-router'
import { groupPhotos, photoThumbUrl } from '../../api/photos'
import { GROUPS_PER_PAGE, usePhotoGroups } from '../../hooks/usePhotoGroups'
import { useSlides } from '../../hooks/useSlides'
import { largestPicture } from '../../lib/photoSource'
import { toOutlinedBirds } from '../../lib/toPhotoView'
import type { PhotoGroup } from '../../types/api'
import { HeaderStrip } from '../ui/HeaderStrip'
import { MessagePill } from '../ui/MessagePill'
import { PageMessage } from '../ui/PageMessage'
import { Pager } from '../ui/Pager'
import { PillButton } from '../ui/PillButton'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { TextLink } from '../ui/TextLink'
import { ZoomViewer } from '../ui/ZoomViewer'
import { BirdOutlines } from './BirdOutlines'
import { GroupRow } from './GroupRow'
import styles from './PhotoGroups.module.css'

type Props = {
  onSightingsChanged: () => void // the groups changed: App reloads the sightings
}

// Another set of photos starts with a fresh selection.
const keyOf = ({ id, photos }: PhotoGroup) => `${id}: ${photos.map((photo) => photo.id).join()}`

export function PhotoGroups({ onSightingsChanged }: Props) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const only = Number(params.get('group')) || null
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const lists = usePhotoGroups(page, only, onSightingsChanged)
  const { suggestions, groups, busy, change } = lists
  const photos = [...suggestions, ...groups].flatMap((group) => group.photos)
  const slides = useSlides({ items: photos })
  const enlarged = slides.current
  const pages = Math.ceil(lists.total / GROUPS_PER_PAGE)
  const ready = lists.status === 'ready'
  const pastTheEnd = ready && page > 1 && page > pages
  const empty = ready && !pastTheEnd && suggestions.length === 0 && groups.length === 0

  const groupAll = () =>
    change(
      `${suggestions.length} groups made.`,
      suggestions.map((group) => {
        const ids = group.photos.map((photo) => photo.id)
        return () => groupPhotos(ids, null, true)
      }),
    )

  const row = (group: PhotoGroup) => (
    <li key={keyOf(group)}>
      <GroupRow
        group={group}
        busy={busy}
        change={change}
        onEnlarge={(photo) => slides.open(photos.indexOf(photo))}
      />
    </li>
  )

  return (
    <div className={styles.page}>
      <HeaderStrip
        title={ready && !only ? `Photo groups · ${lists.total}` : 'Photo groups'}
        documentTitle="Groups"
      />
      <p className={styles.hint}>
        Photos taken seconds apart are one group, whatever birds are on them. Each bird counts once.
      </p>
      {(lists.message || lists.canUndo) && (
        <div className={styles.done}>
          {lists.message && <MessagePill tone="status">{lists.message}</MessagePill>}
          {lists.canUndo && (
            <PillButton onClick={() => void lists.undo()} disabled={busy}>
              Undo
            </PillButton>
          )}
        </div>
      )}
      {only && <TextLink to="/photos/groups">All groups</TextLink>}

      {lists.status === 'loading' && <PlaceholderBlocks variant="cards" />}
      {lists.status === 'error' && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: lists.retry }}
        />
      )}
      {empty && (
        <PageMessage
          title={only ? 'This group is gone.' : 'No groups yet.'}
          text={only ? undefined : 'Photos you take a few seconds apart come together here.'}
          link={{ to: '/photos', label: 'My photos' }}
        />
      )}

      {pastTheEnd && (
        <PageMessage
          title="There are no more groups on this page."
          action={{ label: 'First page', onClick: () => setParams({}) }}
        />
      )}

      {suggestions.length > 0 && (
        <section className={styles.part} aria-label="Suggestions">
          <div className={styles.head}>
            <h2 className={styles.heading}>Belong together? · {lists.suggested}</h2>
            {suggestions.length > 1 && (
              <PillButton disabled={busy} onClick={() => void groupAll()}>
                Group all {suggestions.length}
              </PillButton>
            )}
          </div>
          <p className={styles.hint}>
            The same bird, up to a few minutes later. Click a photo that does not belong, then group
            the rest.
          </p>
          <ul className={styles.list}>{suggestions.map(row)}</ul>
        </section>
      )}

      {groups.length > 0 && (
        <section className={styles.part} aria-label="Your groups">
          {!only && <h2 className={styles.heading}>Your groups</h2>}
          <p className={styles.hint}>Click a photo to take it out or to split the group.</p>
          <ul className={styles.list}>{groups.map(row)}</ul>
        </section>
      )}
      <Pager page={page} pages={pages} onPage={(next) => setParams({ page: String(next) })} />

      {enlarged && (
        <ZoomViewer
          label={`Enlarged photo: ${enlarged.original_name}`}
          title={`${enlarged.common_name ?? 'No bird'} · ${enlarged.original_name}`}
          slide={String(enlarged.id)}
          {...largestPicture(enlarged.id, enlarged.linked_sha256 ?? null)}
          preview={photoThumbUrl(enlarged.id)}
          alt={`Your photo: ${enlarged.original_name}`}
          size={{ width: enlarged.width, height: enlarged.height }}
          overlay={
            enlarged.birds.length > 0
              ? () => (
                  <BirdOutlines
                    width={enlarged.width}
                    height={enlarged.height}
                    birds={toOutlinedBirds(enlarged.birds)}
                  />
                )
              : undefined
          }
          start={enlarged.birds[0]?.box}
          steps={{
            what: 'photo',
            position: `${(slides.index ?? 0) + 1} of ${photos.length}`,
            previous: slides.previous,
            next: slides.next,
          }}
          tools={() => (
            <PillButton onClick={() => void navigate(`/photos/${enlarged.id}`)}>
              Photo notes
            </PillButton>
          )}
          onClose={slides.close}
        />
      )}
    </div>
  )
}
