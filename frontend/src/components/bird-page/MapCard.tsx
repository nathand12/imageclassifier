import type { CreditedImage } from '../../types/view'
import { PictureCard } from './PictureCard'

type Props = { map: CreditedImage | null; commonName: string }

// The range map, shown whole. Only maps with an allowed license get here.
export function MapCard({ map, commonName }: Props) {
  return (
    <PictureCard
      label="RANGE MAP"
      area="map"
      title={`Range map of ${commonName}`}
      what="the map"
      prefix="Map"
      whole
      image={map && { ...map, alt: `Range map of ${commonName}` }}
      empty="No map yet"
    />
  )
}
