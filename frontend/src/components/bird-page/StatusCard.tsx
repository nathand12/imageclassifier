import type { BirdView } from '../../types/view'
import { FixedCard } from '../ui/FixedCard'
import { HandwrittenText } from '../ui/HandwrittenText'

type Props = { status: BirdView['status'] }

// Conservation status on the dark card (white text).
export function StatusCard({ status }: Props) {
  const lines = [status.conservation, status.population, status.trend].filter(
    (line): line is string => line !== null,
  )
  return (
    <FixedCard
      label="STATUS"
      area="status"
      shade="deep"
      empty={lines.length > 0 ? '' : 'Not assessed yet.'}
    >
      {lines.map((line) => (
        <HandwrittenText key={line} as="p" size="lg">
          {line}
        </HandwrittenText>
      ))}
    </FixedCard>
  )
}
