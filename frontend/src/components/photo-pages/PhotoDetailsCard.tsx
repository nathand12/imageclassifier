import { formatDate } from '../../lib/format'
import type { PhotoView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { TintedCard } from '../ui/TintedCard'
import { PlacePicker } from './PlacePicker'
import styles from './PhotoDetailsCard.module.css'

type Props = {
  photo: PhotoView
  saving: boolean
  onPlace: (place: string | null) => void
}

// One handwritten line each for what we know about the photo. Unknown values are left out.
export function PhotoDetailsCard({ photo, saving, onPlace }: Props) {
  const rows: string[] = []
  if (photo.takenAt) rows.push(`Taken ${formatDate(photo.takenAt)}`)
  rows.push(`Uploaded ${formatDate(photo.uploadedAt)}`)
  if (photo.camera) rows.push(`Camera: ${photo.camera}`)
  if (photo.width > 0 && photo.height > 0) rows.push(`Size: ${photo.width} × ${photo.height} px`)

  return (
    <TintedCard shade="soft2" label="PHOTO DETAILS">
      <ul className={styles.list}>
        {rows.map((row) => (
          <li key={row}>
            <HandwrittenText>{row}</HandwrittenText>
          </li>
        ))}
      </ul>
      <PlacePicker label="Place" place={photo.place} disabled={saving} onChange={onPlace} />
    </TintedCard>
  )
}
