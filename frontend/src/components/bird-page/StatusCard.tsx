import type { BirdView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { TintedCard } from '../ui/TintedCard'

type Props = { status: BirdView['status'] }

// Conservation status on the dark card (white text).
export function StatusCard({ status }: Props) {
  const lines = [status.conservation, status.population, status.trend].filter(
    (line): line is string => line !== null,
  )
  if (lines.length === 0) return null
  return (
    <TintedCard shade="deep" label="STATUS">
      {lines.map((line) => (
        <HandwrittenText key={line} as="p" size="lg">
          {line}
        </HandwrittenText>
      ))}
    </TintedCard>
  )
}
