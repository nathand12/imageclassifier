import { useState } from 'react'
import type { CreditedImage } from '../../types/view'
import { CreditLine } from '../bird-page/CreditLine'
import { PillButton } from './PillButton'
import { ZoomViewer } from './ZoomViewer'

export type ViewerImage = Pick<
  CreditedImage,
  'url' | 'credit' | 'source' | 'pageUrl' | 'licenseLabel' | 'licenseUrl'
> & {
  fullUrl?: string // the largest version; `url` shows until it has loaded
  alt: string
}

type Props = {
  title: string
  prefix: 'Photo' | 'Map' | 'Habitat' // starts the credit line
  images: ViewerImage[]
  start?: number
  onClose: () => void
}

// Pictures of the guide in the whole window, with their credit. Several can be stepped through
// with the buttons or the arrow keys.
export function ImageViewer({ title, prefix, images, start = 0, onClose }: Props) {
  const [index, setIndex] = useState(start)
  const image = images[index]
  const many = images.length > 1
  const step = (by: number) => setIndex((index + by + images.length) % images.length)

  return (
    <ZoomViewer
      label={`Enlarged picture: ${title}`}
      title={many ? `${title} · ${index + 1} of ${images.length}` : title}
      src={image.fullUrl ?? image.url}
      preview={image.fullUrl ? image.url : undefined}
      alt={image.alt}
      tools={() =>
        many && (
          <>
            <PillButton onClick={() => step(-1)}>Previous picture</PillButton>
            <PillButton onClick={() => step(1)}>Next picture</PillButton>
          </>
        )
      }
      onKey={(key) => {
        if (many && key === 'ArrowLeft') step(-1)
        if (many && key === 'ArrowRight') step(1)
      }}
      caption={
        <CreditLine
          prefix={prefix}
          credit={image.credit}
          source={image.source}
          sourceUrl={image.pageUrl}
          license={image.licenseLabel}
          licenseUrl={image.licenseUrl}
        />
      }
      onClose={onClose}
    />
  )
}
