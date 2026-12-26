import type { ReactNode } from 'react'
import { useState } from 'react'
import { EnlargeButton } from '../ui/EnlargeButton'
import { HandwrittenText } from '../ui/HandwrittenText'
import { ImageViewer, type ViewerImage } from '../ui/ImageViewer'
import { CreditLine } from './CreditLine'
import styles from './PictureCard.module.css'

type Props = {
  label: string
  area: string // its place in the page's grid
  title: string // of the enlarged picture
  what: string // for "Enlarge the map"
  prefix: 'Map' | 'Habitat' // starts the credit line
  image: ViewerImage | null // null shows `empty`
  empty: string
  whole?: boolean // never crop the picture
  aside?: ReactNode // at the end of the heading row
}

// A card that is one picture with its credit. The picture takes the room the grid gives it.
export function PictureCard(props: Props) {
  const { label, area, title, what, prefix, image, empty, whole = false, aside } = props
  const [failed, setFailed] = useState<string | null>(null) // the address that did not load
  const [open, setOpen] = useState(false)
  const shown = image && image.url !== failed ? image : null

  return (
    <section className={styles.card} style={{ gridArea: area }}>
      <div className={styles.head}>
        <h2 className={styles.label}>{label}</h2>
        {aside}
      </div>
      <div className={`${styles.picture} ${whole ? styles.whole : ''}`}>
        {shown ? (
          <>
            <img
              src={shown.url}
              alt={shown.alt}
              loading="lazy"
              decoding="async"
              onError={() => setFailed(shown.url)}
            />
            <EnlargeButton what={what} onClick={() => setOpen(true)} />
          </>
        ) : (
          <HandwrittenText size="lg">{empty}</HandwrittenText>
        )}
      </div>
      {shown && (
        <div className={styles.credit}>
          <CreditLine
            prefix={prefix}
            credit={shown.credit}
            source={shown.source}
            sourceUrl={shown.pageUrl}
            license={shown.licenseLabel}
            licenseUrl={shown.licenseUrl}
          />
        </div>
      )}
      {open && shown && (
        <ImageViewer
          title={title}
          prefix={prefix}
          images={[shown]}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  )
}
