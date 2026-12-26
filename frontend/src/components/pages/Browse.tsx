// /  (tab BROWSE). Neutral colors; the color dot is the only bird color.
// `q` and `habitat` come from the address: /?q=robin&habitat=Forest
import { useSearchParams } from 'react-router'
import { useBirdSearch } from '../../hooks/useBirdSearch'
import { getBirdTheme } from '../../lib/colors'
import { getHabitat } from '../../lib/habitats'
import { toCreditedPhoto } from '../../lib/toBirdView'
import type { Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { PillButton } from '../ui/PillButton'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import type { BirdCardData } from './BirdCard'
import { BirdCardGrid } from './BirdCardGrid'
import styles from './Browse.module.css'

export type Props = {
  sightings: Sightings // for "seen 3x" on a card
}

export function Browse({ sightings }: Props) {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const habitat = params.get('habitat')
  const search = useBirdSearch(q, habitat)
  const filtered = q !== '' || habitat !== null

  // "Browse · 854 birds" or "12 results for 'robin'"
  let title = 'Browse'
  if (search.status === 'ready' || search.items.length > 0) {
    if (!filtered) {
      title = `Browse · ${search.total} ${search.total === 1 ? 'bird' : 'birds'}`
    } else {
      const word = search.total === 1 ? 'result' : 'results'
      const forQ = q ? ` for '${q}'` : ''
      const inHabitat = habitat ? ` in ${habitat}` : ''
      title = `${search.total} ${word}${forQ}${inHabitat}`
    }
  }

  const cards: BirdCardData[] = search.items.map((bird) => ({
    id: bird.id,
    name: bird.common_name,
    pop: getBirdTheme(bird.colors, bird.id).pop,
    scientificName: bird.scientific_name,
    family: bird.family_common,
    habitat: bird.habitat_primary
      ? (getHabitat(bird.habitat_primary).label ?? bird.habitat_primary)
      : undefined,
    seen: sightings[bird.id]?.count,
    photo: toCreditedPhoto(bird.photo),
  }))

  const noResults = search.status === 'ready' && search.items.length === 0
  return (
    <>
      <HeaderStrip title={title} documentTitle="Browse" />
      <LiveRegion message={noResults ? 'No birds found.' : ''} />
      <div className={styles.page}>
        {search.status === 'loading' && search.items.length === 0 && (
          <PlaceholderBlocks variant="grid" count={8} />
        )}
        {cards.length > 0 && <BirdCardGrid birds={cards} label="Birds" />}
        {search.status === 'error' && (
          <PageMessage
            title="The bird list didn't load."
            action={{ label: 'Try again', onClick: search.retry }}
          />
        )}
        {noResults && (
          <PageMessage
            title={q ? `No birds match '${q}'.` : 'No birds match that filter.'}
            action={{ label: 'Clear search', onClick: () => setParams({}) }}
          />
        )}
        {search.hasMore && search.status !== 'error' && (
          <div className={styles.more}>
            <PillButton onClick={search.loadMore} disabled={search.loadingMore}>
              {search.loadingMore ? 'Loading…' : 'Load more'}
            </PillButton>
          </div>
        )}
      </div>
    </>
  )
}
