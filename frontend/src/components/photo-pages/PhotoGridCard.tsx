import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ListPlace } from '../../hooks/useNeighbors'
import { formatDate } from '../../lib/format'
import type { PhotoCardView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { EnlargeButton } from '../ui/EnlargeButton'
import { PictureBox } from '../ui/PictureBox'
import styles from './PhotoGridCard.module.css'

type Props = {
  photo: PhotoCardView
  place: ListPlace // of this card, for the photo's own page
  onEnlarge: () => void
  picking: boolean // a click picks the card instead of opening it
  picked: boolean
  onPick: (range: boolean) => void // range: Shift was held down
}

const TAGS_SHOWN = 3
const TAGS_OF_GROUP = 8
const cardId = (id: number) => `photo-${id}`

// One card of the My photos grid. The link on its name covers the card and opens the photo's
// notes, or the review when a bird on it waits; the button on the picture enlarges it.
// After a search for a bird, the photo is shown whole with a box around each match.
export function PhotoGridCard(props: Props) {
  const { photo, place, onEnlarge, picking, picked, onPick } = props
  const isGroup = photo.groupTags.length > 0
  const tags = isGroup ? photo.groupTags : photo.tags
  const most = isGroup ? TAGS_OF_GROUP : TAGS_SHOWN
  const names = tags.map((tag) => tag.name).join(', ') || photo.fileName
  const searched = photo.boxes.length > 0
  const hidden = tags.length - most
  return (
    <article className={`${styles.card} ${picked ? styles.picked : ''}`}>
      {picking ? (
        <label className={styles.pick}>
          <input
            id={cardId(photo.id)}
            type="checkbox"
            checked={picked}
            onChange={({ nativeEvent }) =>
              onPick(nativeEvent instanceof MouseEvent && nativeEvent.shiftKey)
            }
            aria-label={`Select ${names}, ${photo.fileName}`}
          />
        </label>
      ) : (
        <Link
          id={cardId(photo.id)}
          to={photo.href}
          state={{ list: place }}
          className={styles.link}
          aria-label={`${photo.opens}: ${names}`}
        />
      )}
      <PictureBox className={searched ? styles.whole : ''}>
        <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" />
        {searched && (
          // The same trick as on the photo's own page: the view box is the photo's size.
          <svg
            className={styles.overlay}
            viewBox={`0 0 ${photo.width} ${photo.height}`}
            aria-hidden="true"
          >
            {photo.boxes.map(({ detectionId, box }) => {
              const place = {
                x: box.x1,
                y: box.y1,
                width: box.x2 - box.x1,
                height: box.y2 - box.y1,
              }
              return (
                <g key={detectionId}>
                  <rect className={styles.halo} {...place} />
                  <rect className={styles.found} {...place} />
                </g>
              )
            })}
          </svg>
        )}
        <EnlargeButton corner what={photo.fileName} onClick={onEnlarge} />
      </PictureBox>
      {tags.length === 0 && <span className={styles.name}>{photo.fileName}</span>}
      {tags.slice(0, most).map((tag) => (
        <span key={tag.name} className={styles.name}>
          <ColorDot color={tag.pop} />
          {tag.count > 1 ? `${tag.name} ×${tag.count}` : tag.name}
        </span>
      ))}
      {hidden > 0 && <span className={styles.meta}>+{hidden} more</span>}
      {photo.toCheck > 0 && <span className={styles.meta}>+{photo.toCheck} to check</span>}
      <span className={styles.meta}>
        <span>{formatDate(photo.date)}</span>
        {photo.place && <span>{photo.place}</span>}
      </span>
      {photo.groupSize > 1 && (
        <GroupNote linked={!picking} group={photo.groupId}>
          {photo.groupSize} photos together
        </GroupNote>
      )}
      <span className={styles.status}>{photo.statusWord}</span>
    </article>
  )
}

type GroupNoteProps = { linked: boolean; group: number | null; children: ReactNode }

// Leads to the group. While photos are picked, a click anywhere on the card picks it.
function GroupNote({ linked, group, children }: GroupNoteProps) {
  if (!linked || group === null) return <span className={styles.group}>{children}</span>
  return (
    <Link to={`/photos/groups?group=${group}`} className={`${styles.group} ${styles.toGroup}`}>
      {children}
    </Link>
  )
}
