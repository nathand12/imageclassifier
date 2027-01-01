// /  (tab BROWSE). Neutral colors; the color dot is the only bird color.
// The whole search is in the address: /?q=robin&where=OH&habitat=Forest&sort=largest&page=2
import { useSearchParams } from 'react-router'
import { useBirdSearch } from '../../hooks/useBirdSearch'
import { FILTERS, type FilterName } from '../../lib/birdFilters'
import { getBirdTheme } from '../../lib/colors'
import { getHabitat } from '../../lib/habitats'
import { placeName, statesOf } from '../../lib/places'
import { BIRD_SORTS, usePreferences } from '../../lib/preferences'
import { toCreditedPhoto } from '../../lib/toBirdView'
import type { Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { Pager } from '../ui/Pager'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import type { BirdCardData } from './BirdCard'
import { BirdCardGrid } from './BirdCardGrid'
import { BirdFilterBar } from './BirdFilterBar'

export type Props = {
  sightings: Sightings // for "seen 3x" on a card
}

export function Browse({ sightings }: Props) {
  const [params, setParams] = useSearchParams()
  const preferences = usePreferences()
  const q = params.get('q') ?? ''
  const values = Object.fromEntries(
    FILTERS.map((name) => [name, params.get(name) ?? '']),
  ) as Record<FilterName, string>
  const sort = BIRD_SORTS.find((s) => s.value === params.get('sort'))?.value ?? preferences.sort
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)

  const { where, ...filters } = values
  const search = useBirdSearch({
    q,
    ...filters,
    states: statesOf(where).join(','),
    sort,
    limit: preferences.pageSize,
    page,
  })
  const pages = Math.ceil(search.total / preferences.pageSize)
  const filtered = q !== '' || FILTERS.some((name) => values[name])

  // Changes one part of the address and keeps the others. Another search starts at page 1.
  function change(name: string, value: string, replace = false) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    setParams(next, { replace })
  }

  // "Browse · 854 birds" or "12 results for 'robin' in Ohio"
  let title = 'Browse'
  if (search.status === 'ready' || search.total > 0) {
    if (!filtered) {
      title = `Browse · ${search.total} ${search.total === 1 ? 'bird' : 'birds'}`
    } else {
      const forQ = q ? ` for '${q}'` : ''
      const place = placeName(where)
      title = `${search.total} ${search.total === 1 ? 'result' : 'results'}${forQ}${place ? ` in ${place}` : ''}`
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
      <BirdFilterBar
        values={values}
        sort={sort}
        onChange={change}
        onClear={() => setParams(q ? { q } : {})}
      />
      {search.status === 'loading' && (
        <PlaceholderBlocks variant="grid" count={preferences.pageSize} />
      )}
      <BirdCardGrid
        birds={cards}
        label="Birds"
        paging={{
          loading: search.status === 'loading',
          page,
          pages,
          pageSize: preferences.pageSize,
          total: search.total,
          onPage: (n) => change('page', n > 1 ? String(n) : '', true),
        }}
      />
      {search.status === 'error' && (
        <PageMessage
          title="The bird list didn't load."
          action={{ label: 'Try again', onClick: search.retry }}
        />
      )}
      {noResults && (
        <PageMessage
          title={q ? `No birds match '${q}'.` : 'No birds match these filters.'}
          action={{ label: 'Show all birds', onClick: () => setParams({}) }}
        />
      )}
      <Pager page={page} pages={pages} onPage={(n) => change('page', n > 1 ? String(n) : '')} />
    </>
  )
}
