import { TintedCard } from '../ui/TintedCard'
import { ClampedText } from './ClampedText'

type Props = { summary: string | null }

export function AboutCard({ summary }: Props) {
  if (!summary) return null
  return (
    <TintedCard shade="soft2" label="ABOUT">
      <ClampedText text={summary} />
    </TintedCard>
  )
}
