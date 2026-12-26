import type { BirdView } from '../../types/view'
import { FixedCard } from '../ui/FixedCard'
import { HandwrittenText } from '../ui/HandwrittenText'
import { Text } from './Text'

type Props = { diet: BirdView['diet'] }

export function DietCard({ diet }: Props) {
  const known = diet.line || diet.notes
  return (
    <FixedCard
      label="WHAT IT EATS"
      area="diet"
      shade="soft2"
      empty={known ? '' : 'Nothing recorded yet.'}
    >
      {diet.line && (
        <HandwrittenText as="p" size="lg">
          {diet.line}
        </HandwrittenText>
      )}
      {diet.notes && <Text>{diet.notes}</Text>}
    </FixedCard>
  )
}
