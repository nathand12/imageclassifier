import { useState, type ReactNode } from 'react'
import type { CreditedImage } from '../../types/view'
import { CreditLine } from '../bird-page/CreditLine'
import { ZoomViewer, type Steps } from './ZoomViewer'

export type ViewerImage = Pick<
  CreditedImage,
  'url' | 'credit' | 'source' | 'pageUrl' | 'licenseLabel' | 'licenseUrl'
> & {
  fullUrl?: string // the largest version; `url` shows until it has loaded
  alt: string
  label?: string // what the picture shows, only when the data says so: "Male"
}

type Props = {
  title: string
  prefix: 'Photo' | 'Map' | 'Habitat' // starts the credit line
  images: ViewerImage[]
  start?: number
  steps?: Steps // to the pictures of other birds, where `images` is the one picture of this bird
  tools?: ReactNode // more buttons
  onClose: () => void
}

// Pictures of the guide in the whole window, with their credit. Several can be stepped through
// around the end.
export function ImageViewer(props: Props) {
  const { title, prefix, images, start = 0, steps, tools, onClose } = props
  const [index, setIndex] = useState(start)
  const image = images[index]
  const many = images.length > 1
  const step = (by: number) => setIndex((index + by + images.length) % images.length)
  const own: Steps = {
    what: 'picture',
    position: `${index + 1} of ${images.length}`,
    previous: () => step(-1),
    next: () => step(1),
  }

  return (
    <ZoomViewer
      label={`Enlarged picture: ${title}`}
      title={image.label ? `${title} · ${image.label}` : title}
      steps={steps ?? (many ? own : undefined)}
      src={image.fullUrl ?? image.url}
      preview={image.fullUrl ? image.url : undefined}
      alt={image.alt}
      tools={() => tools}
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
