import { useId } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../../lib/format'
import type { SpottedFamily } from '../../lib/spottedFamilies'
import { toCreditedPhoto } from '../../lib/toBirdView'
import type { BirdSummary } from '../../types/api'
import type { Sighting, Sightings } from '../../types/view'
import styles from './FamilyCard.module.css'

type Props = {
  family: SpottedFamily
  sightings: Sightings
  open: boolean
  onToggle: () => void
}

// One family: its name and "12 of 65". Opened, it lists its birds.
export function FamilyCard({ family, sightings, open, onToggle }: Props) {
  const listId = useId()
  const { name, spotted, total, birds } = family
  return (
    <section className={`${styles.family} ${open ? styles.open : ''}`} aria-label={name}>
      <h2 className={styles.heading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={onToggle}
        >
          <span className={styles.arrow} aria-hidden="true">
            ›
          </span>
          <span className={styles.name}>{name}</span>{' '}
          <span className={styles.count}>
            {spotted} of {total}
          </span>
          <span className={styles.track} aria-hidden="true">
            <span className={styles.bar} style={{ width: `${(spotted / total) * 100}%` }} />
          </span>
        </button>
      </h2>
      {open && (
        <ul id={listId} className={styles.birds}>
          {birds.map((bird) => (
            <li key={bird.id}>
              <BirdRow bird={bird} sighting={sightings[bird.id]} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// A spotted bird has a check mark and its date; one that is left is faded.
function BirdRow({ bird, sighting }: { bird: BirdSummary; sighting?: Sighting }) {
  const photo = toCreditedPhoto(bird.photo)
  return (
    <Link to={`/birds/${bird.id}`} className={`${styles.bird} ${sighting ? '' : styles.left}`}>
      <span className={styles.photo}>
        {photo && (
          <img
            src={photo.thumbUrl ?? photo.url}
            alt=""
            title={photo.credit ?? undefined}
            loading="lazy"
            decoding="async"
          />
        )}
      </span>
      <span className={styles.text}>
        <span className={styles.birdName}>{bird.common_name}</span>{' '}
        <span className={styles.detail}>
          {sighting ? `${sighting.count}× · last ${formatDate(sighting.lastSeen)}` : 'Not yet'}
        </span>
      </span>
      {sighting && (
        <span className={styles.check} aria-hidden="true">
          ✓
        </span>
      )}
    </Link>
  )
}
