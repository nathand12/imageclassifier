import { useState } from 'react'
import { useBirdFamilies } from '../../hooks/useBirdFamilies'
import { FILTERS, type FilterName } from '../../lib/birdFilters'
import { HABITAT_ROWS } from '../../lib/habitats'
import { PROVINCES, REGIONS, STATES, placeName, type PlaceOption } from '../../lib/places'
import { BIRD_SORTS, PAGE_SIZES, setPreferences, usePreferences } from '../../lib/preferences'
import { PillButton } from '../ui/PillButton'
import { Select, type Option } from '../ui/Select'
import styles from './BirdFilterBar.module.css'

type Props = {
  values: Record<FilterName, string> // '' when a filter is not used
  sort: string
  onChange: (name: FilterName | 'sort' | 'page', value: string) => void
  onClear: () => void
}

const COLORS = 'black|blue|brown|buff|gray|green|orange|pink|purple|red|rufous|white|yellow'
const SIZES = 'very small|small|medium|large|very large'
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const words = (list: string): Option[] =>
  list.split('|').map((value) => ({ value, label: capital(value) }))
const places = (list: PlaceOption[]): Option[] =>
  list.map(({ value, name }) => ({ value, label: name }))
const any = (label: string): Option => ({ value: '', label })

// Everything the list of birds can be narrowed and sorted by. On a narrow page the filters are
// behind one button.
export function BirdFilterBar({ values, sort, onChange, onClear }: Props) {
  const families = useBirdFamilies()
  const { home, pageSize } = usePreferences()
  const [open, setOpen] = useState(false)
  const used = FILTERS.filter((name) => values[name]).length
  const homeName = placeName(home)

  return (
    <div className={styles.bar}>
      <div className={styles.toggle}>
        <PillButton tone="slate" selected={open} onClick={() => setOpen(!open)}>
          {used > 0 ? `Filters (${used})` : 'Filters and sorting'}
        </PillButton>
      </div>
      <div className={`${styles.fields} ${open ? styles.open : ''}`}>
        <Select
          label="Where it lives"
          value={values.where}
          onChange={(value) => onChange('where', value)}
          options={[
            any('Anywhere'),
            ...(homeName ? [{ value: home, label: `My area: ${homeName}` }] : []),
            { group: 'Regions', options: places(REGIONS.filter((r) => r.value !== home)) },
            { group: 'US states', options: places(STATES.filter((s) => s.value !== home)) },
            { group: 'Canada', options: places(PROVINCES.filter((p) => p.value !== home)) },
          ]}
        />
        <Select
          label="Habitat"
          value={values.habitat}
          onChange={(value) => onChange('habitat', value)}
          options={[
            any('All habitats'),
            ...HABITAT_ROWS.map((row) => ({ value: row.value, label: capital(row.label) })),
          ]}
        />
        <Select
          label="Family"
          value={values.family}
          onChange={(value) => onChange('family', value)}
          options={[any('All families'), ...families.map((name) => ({ value: name, label: name }))]}
        />
        <Select
          label="Main color"
          value={values.color}
          onChange={(value) => onChange('color', value)}
          options={[any('Any color'), ...words(COLORS)]}
        />
        <Select
          label="Size"
          value={values.size}
          onChange={(value) => onChange('size', value)}
          options={[any('Any size'), ...words(SIZES)]}
        />
        <Select
          label="Spotted"
          value={values.seen}
          onChange={(value) => onChange('seen', value)}
          options={[
            any('All birds'),
            { value: 'true', label: 'Spotted' },
            { value: 'false', label: 'Not yet' },
          ]}
        />
        <Select
          label="Sort by"
          value={sort}
          onChange={(value) => onChange('sort', value)}
          options={[...BIRD_SORTS]}
        />
        <Select
          label="Per page"
          value={String(pageSize)}
          onChange={(value) => {
            setPreferences({ pageSize: Number(value) })
            onChange('page', '') // the old page number means other birds now
          }}
          options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
        />
        {used > 0 && (
          <div className={styles.clear}>
            <PillButton onClick={onClear}>Clear filters</PillButton>
          </div>
        )}
      </div>
    </div>
  )
}
