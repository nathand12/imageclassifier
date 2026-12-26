import { FixedCard } from '../ui/FixedCard'
import { Text } from './Text'

type Props = { summary: string | null }

export function AboutCard({ summary }: Props) {
  return (
    <FixedCard
      label="ABOUT"
      area="about"
      shade="soft2"
      empty={summary ? '' : 'No description yet.'}
    >
      <Text>{summary}</Text>
    </FixedCard>
  )
}
