// /spotted  (tab SPOTTED). The checklist of the guide: what is spotted and what is left.
// Everything chosen is in the address, so "Back" from a bird finds the list as it was:
// /spotted?show=left&where=OH&q=duck&open=all&family=Ducks
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { useAllBirds } from '../../hooks/useAllBirds'
import { PROVINCES, REGIONS, STATES, placeName, statesOf } from '../../lib/places'
import type { PlaceOption } from '../../lib/places'
import { usePreferences } from '../../lib/preferences'
import { spottedFamilies, type SpottedView } from '../../lib/spottedFamilies'
import type { Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { PageMessage } from '../ui/PageMessage'
import { PillButton } from '../ui/PillButton'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { Select, type Option } from '../ui/Select'
import { FamilyCard } from './FamilyCard'
import styles from './Spotted.module.css'

export type Props = {
  sightings: Sightings // the user's sightings, keyed by bird id
  loaded: boolean // false until the first load finished
}

export function Spotted({ sightings, loaded }: Props) {
  const [params, setParams] = useSearchParams()
  const { home } = usePreferences()
  const show = params.get('show')
  const view: SpottedView = show === 'spotted' || show === 'left' ? show : 'all'
  const where = params.get('where') ?? ''
  const q = params.get('q') ?? ''
  const { status, birds, retry } = useAllBirds(statesOf(where).join(','))
  const ready = loaded && status === 'ready'

  const families = useMemo(
    () => spottedFamilies(birds, sightings, view, q),
    [birds, sightings, view, q],
  )

  // Spotted birds and search results show at once; all the others wait for a click on the family.
  // `family` in the address lists the ones that differ from the rest.
  const all = params.get('open')
  const openByDefault = all ? all === 'all' : view === 'spotted' || q.trim() !== ''
  const clicked = params.getAll('family')
  const isOpen = (name: string) => clicked.includes(name) !== openByDefault

  function change(edit: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params)
    edit(next)
    setParams(next, { replace: true })
  }
  function choose(name: 'show' | 'where' | 'q' | 'open', value: string) {
    change((next) => {
      if (value) next.set(name, value)
      else next.delete(name)
      if (name === 'where') return
      next.delete('family')
      if (name !== 'open') next.delete('open')
    })
  }
  function toggle(name: string) {
    change((next) => {
      next.delete('family')
      const others = clicked.filter((each) => each !== name)
      for (const each of clicked.includes(name) ? others : [...others, name])
        next.append('family', each)
    })
  }

  const spotted = birds.filter((bird) => bird.id in sightings).length
  const place = placeName(where)
  const views: [SpottedView, string, number][] = [
    ['all', 'All birds', birds.length],
    ['spotted', 'Spotted', spotted],
    ['left', 'Left to find', birds.length - spotted],
  ]
  const places = (list: PlaceOption[]): Option[] =>
    list.filter((p) => p.value !== home).map(({ value, name }) => ({ value, label: name }))
  const homeName = placeName(home)
  const anyOpen = families.some((family) => isOpen(family.name))

  return (
    <>
      <HeaderStrip
        title={
          ready
            ? `Spotted · ${spotted} of ${birds.length} birds${place ? ` in ${place}` : ''}`
            : 'Spotted'
        }
        documentTitle="Spotted"
      />
      <ul className={styles.views} aria-label="Show">
        {views.map(([value, label, count]) => (
          <li key={value}>
            <PillButton
              tone="slate"
              selected={value === view}
              onClick={() => choose('show', value === 'all' ? '' : value)}
            >
              {`${label} `}
              {ready && <span className={styles.count}>{count}</span>}
            </PillButton>
          </li>
        ))}
      </ul>
      <div className={styles.bar}>
        <label className={styles.search}>
          Bird or family
          <input type="search" value={q} onChange={(event) => choose('q', event.target.value)} />
        </label>
        <Select
          label="Where it lives"
          value={where}
          onChange={(value) => choose('where', value)}
          options={[
            { value: '', label: 'Anywhere' },
            ...(homeName ? [{ value: home, label: `My area: ${homeName}` }] : []),
            { group: 'Regions', options: places(REGIONS) },
            { group: 'US states', options: places(STATES) },
            { group: 'Canada', options: places(PROVINCES) },
          ]}
        />
        {ready && families.length > 0 && (
          <PillButton onClick={() => choose('open', anyOpen ? 'none' : 'all')}>
            {anyOpen ? 'Close all' : 'Open all'}
          </PillButton>
        )}
      </div>

      {status === 'error' && (
        <PageMessage
          title="The bird list didn't load."
          action={{ label: 'Try again', onClick: retry }}
        />
      )}
      {!ready && status !== 'error' && <PlaceholderBlocks variant="grid" count={12} />}
      {ready && families.length > 0 && (
        <div className={styles.families}>
          {families.map((family) => (
            <FamilyCard
              key={family.name}
              family={family}
              sightings={sightings}
              open={isOpen(family.name)}
              onToggle={() => toggle(family.name)}
            />
          ))}
        </div>
      )}
      {ready && families.length === 0 && (
        <PageMessage
          title={
            q.trim()
              ? `No birds here match “${q.trim()}”.`
              : view === 'left'
                ? 'You have spotted every bird here.'
                : 'No birds spotted here yet.'
          }
          action={{ label: 'Show all birds', onClick: () => setParams({}, { replace: true }) }}
        />
      )}
    </>
  )
}
