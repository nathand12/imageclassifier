import type { BirdView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { TintedCard } from '../ui/TintedCard'
import { ClampedText } from './ClampedText'

type Props = { diet: BirdView['diet'] }

export function DietCard({ diet }: Props) {
  if (!diet.line && !diet.notes) return null
  return (
    <TintedCard shade="soft2" label="WHAT IT EATS">
      {diet.line && (
        <HandwrittenText as="p" size="lg">
          {diet.line}
        </HandwrittenText>
      )}
      {diet.notes && <ClampedText text={diet.notes} />}
    </TintedCard>
  )
}
