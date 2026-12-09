import { useState } from 'react'
import type { BirdView } from '../../types/view'
import { Pill } from '../ui/Pill'
import { ClampedText } from './ClampedText'
import { CreditLine } from './CreditLine'
import { PaperCard } from './PaperCard'
import styles from './RangeCard.module.css'

type Props = { range: BirdView['range']; commonName: string }

// "where it lives": migration, two texts, and the range map when its license is allowed.
export function RangeCard({ range, commonName }: Props) {
  const [mapFailed, setMapFailed] = useState(false)
  const map = mapFailed ? null : range.map
  if (!range.migration && !range.habitatText && !range.summary && !map) return null

  return (
    <PaperCard heading="where it lives">
      {range.migration && (
        <div>
          <Pill>{range.migration}</Pill>
        </div>
      )}
      {range.habitatText && <ClampedText text={range.habitatText} />}
      {range.summary && <ClampedText text={range.summary} />}
      {map && (
        <figure className={styles.figure}>
          {/* A map is shown whole, never cropped. */}
          <img
            className={styles.map}
            src={map.url}
            alt={`Range map of ${commonName}`}
            loading="lazy"
            onError={() => setMapFailed(true)}
          />
          <figcaption>
            <CreditLine
              prefix="Map"
              credit={map.credit}
              source={map.source}
              sourceUrl={map.pageUrl}
              license={map.licenseLabel}
              licenseUrl={map.licenseUrl}
            />
          </figcaption>
        </figure>
      )}
    </PaperCard>
  )
}
