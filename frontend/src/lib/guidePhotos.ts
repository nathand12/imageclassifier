// The photos of a bird in the guide, for the places that show several.

import type { ViewerImage } from '../components/ui/ImageViewer'
import type { CreditedImage } from '../types/view'

// Only what the source says about a photo; most say nothing. The age comes first: a young male
// often looks like a female.
export function labelOf({ juvenile, sex }: CreditedImage): 'Juvenile' | 'Male' | 'Female' | null {
  if (juvenile) return 'Juvenile'
  return sex ? (sex === 'male' ? 'Male' : 'Female') : null
}

export function altOf(photo: CreditedImage, commonName: string): string {
  const label = labelOf(photo)
  return label ? `Photo of a ${label.toLowerCase()} ${commonName}` : `Photo of ${commonName}`
}

export const toViewerImages = (photos: CreditedImage[], commonName: string): ViewerImage[] =>
  photos.map((photo) => ({
    ...photo,
    url: photo.largeUrl ?? photo.url,
    alt: altOf(photo, commonName),
    label: labelOf(photo) ?? undefined,
  }))
