// /sightings (tab MY SIGHTINGS).
import { useState } from 'react'
import { formatDate } from '../../lib/format'
import type { Sighting, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { Select } from '../ui/Select'
import { TextLink } from '../ui/TextLink'
import type { BirdCardData } from './BirdCard'
import { BirdCardGrid } from './BirdCardGrid'
import styles from './MySightings.module.css'

export type Props = {
  sightings: Sightings // the user's sightings, keyed by bird id
  loaded: boolean // false until the first load finished: show placeholders, not the empty state
  total: number | null // birds in the guide; null while unknown
}

// ISO dates sort correctly as plain text.
const SORTS: { value: string; label: string; order: (a: Sighting, b: Sighting) => number }[] = [
  { value: 'last', label: 'Last seen', order: (a, b) => b.lastSeen.localeCompare(a.lastSeen) },
  {
    value: 'first',
    label: 'Newest birds',
    order: (a, b) => b.firstSeen.localeCompare(a.firstSeen),
  },
  { value: 'most', label: 'Seen most', order: (a, b) => b.count - a.count },
  { value: 'name', label: 'Name, A to Z', order: (a, b) => a.name.localeCompare(b.name) },
]

export function MySightings({ sightings, loaded, total }: Props) {
  const [sort, setSort] = useState('last')
  const [q, setQ] = useState('')
  const all = Object.entries(sightings)
  const order = SORTS.find((s) => s.value === sort)?.order
  const words = q.trim().toLowerCase()
  const cards: BirdCardData[] = all
    .filter(([, sighting]) => sighting.name.toLowerCase().includes(words))
    .sort(([, a], [, b]) => order?.(a, b) ?? 0)
    .map(([id, sighting]) => ({
      id,
      name: sighting.name,
      pop: sighting.pop,
      photo: sighting.photo,
      seen: sighting.count,
      firstSeen: formatDate(sighting.firstSeen),
    }))

  const birds = all.length === 1 ? 'bird' : 'birds'
  const title = loaded
    ? `My sightings · ${all.length} ${total ? `of ${total} birds` : birds}`
    : 'My sightings'

  return (
    <>
      <HeaderStrip title={title} documentTitle="My sightings" />
      {!loaded && <PlaceholderBlocks variant="grid" count={12} />}
      {loaded && all.length > 0 && (
        <>
          <div className={styles.bar}>
            <label className={styles.search}>
              Find a bird
              <input type="search" value={q} onChange={(event) => setQ(event.target.value)} />
            </label>
            <Select label="Sort by" value={sort} options={SORTS} onChange={setSort} />
          </div>
          {cards.length > 0 ? (
            <BirdCardGrid birds={cards} label="Birds you have seen" />
          ) : (
            <PageMessage
              title={`You have not seen a bird called “${q.trim()}” yet.`}
              action={{ label: 'Show all', onClick: () => setQ('') }}
            />
          )}
        </>
      )}
      {loaded && all.length === 0 && (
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
    </>
  )
}
