import { Link } from 'react-router'
import { useDailyBird } from '../../hooks/useDailyBird'
import { placeName } from '../../lib/places'
import { usePreferences } from '../../lib/preferences'
import { toCreditedPhoto } from '../../lib/toBirdView'
import styles from './DailyBirdCard.module.css'

// A different bird every day, with its photo. The card takes the free height of the left page.
export function DailyBirdCard() {
  const { home } = usePreferences()
  const bird = useDailyBird(home)
  const photo = toCreditedPhoto(bird?.photo)
  if (!bird || !photo) return null
  const place = placeName(home)

  return (
    <Link to={`/birds/${bird.id}`} className={styles.card}>
      <span className={styles.label}>Bird of the day{place ? ` in ${place}` : ''}</span>
      <span className={styles.photo}>
        <img src={photo.url} alt="" loading="lazy" decoding="async" />
      </span>
      <span className={styles.name}>{bird.common_name}</span>
      {photo.credit && <span className={styles.credit}>{photo.credit}</span>}
    </Link>
  )
}
