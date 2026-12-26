import type { BirdView } from '../../types/view'
import { FixedCard } from '../ui/FixedCard'
import { Text } from './Text'

type Props = { range: BirdView['range'] }

const MIGRATION: Record<string, string> = {
  sedentary: 'Stays all year',
  migratory: 'Migrates',
  partial: 'Some migrate, some stay',
}

// Where the bird lives, in words. The map has its own card.
export function RangeCard({ range }: Props) {
  const migration = range.migration && (MIGRATION[range.migration] ?? range.migration)
  const known = migration || range.habitatText || range.summary || range.foundIn
  return (
    <FixedCard label="WHERE IT LIVES" area="where" empty={known ? '' : 'Nothing recorded yet.'}>
      {migration && <Text>{migration}.</Text>}
      {range.habitatText && <Text>{range.habitatText}</Text>}
      {range.foundIn && <Text>{range.foundIn}</Text>}
      {range.summary && <Text>{range.summary}</Text>}
    </FixedCard>
  )
}
