// /sightings (tab MY SIGHTINGS).
import { formatDate } from '../../lib/format'
import type { Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { TextLink } from '../ui/TextLink'
import type { BirdCardData } from './BirdCard'
import { BirdCardGrid } from './BirdCardGrid'
import styles from './MySightings.module.css'

export type Props = {
  sightings: Sightings // the user's sightings, keyed by bird id
  loaded: boolean // false until the first load finished: show placeholders, not the empty state
}

export function MySightings({ sightings, loaded }: Props) {
  // Most recently seen first. ISO dates sort correctly as plain text.
  const cards: BirdCardData[] = Object.entries(sightings)
    .sort(([, a], [, b]) => b.lastSeen.localeCompare(a.lastSeen))
    .map(([id, sighting]) => ({
      id,
      name: sighting.name,
      pop: sighting.pop,
      seen: sighting.count,
      firstSeen: formatDate(sighting.firstSeen),
    }))

  const title = loaded
    ? `My sightings · ${cards.length} ${cards.length === 1 ? 'bird' : 'birds'}`
    : 'My sightings'

  return (
    <>
      <HeaderStrip title={title} documentTitle="My sightings" />
      <div className={styles.page}>
        {!loaded && <PlaceholderBlocks variant="grid" count={6} />}
        {loaded && cards.length > 0 && <BirdCardGrid birds={cards} label="Birds you have seen" />}
        {loaded && cards.length === 0 && (
          <>
            <PageMessage
              title="No sightings yet."
              text="Identify a photo, or open a bird and press + when you see one."
            />
            <div className={styles.links}>
              <TextLink to="/identify">Identify a photo</TextLink>
              <TextLink to="/">Browse the birds</TextLink>
            </div>
          </>
        )}
      </div>
    </>
  )
}
