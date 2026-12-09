import type { ReactNode } from 'react'
import styles from './CreditLine.module.css'

type Props = {
  prefix: 'Photo' | 'Map' | 'Habitat'
  credit: string | null
  source: string | null
  sourceUrl: string | null // the source name links here
  license: string // already readable: "CC BY"
  licenseUrl: string | null // the license name links here (only when the version is known)
}

// "Photo: Jane Doe · iNaturalist · CC BY". Missing parts are left out.
export function CreditLine({ prefix, credit, source, sourceUrl, license, licenseUrl }: Props) {
  const parts: ReactNode[] = []
  if (credit) parts.push(credit)
  if (source) {
    parts.push(
      sourceUrl ? (
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
          {source}
        </a>
      ) : (
        source
      ),
    )
  }
  if (license) {
    parts.push(
      licenseUrl ? (
        <a href={licenseUrl} target="_blank" rel="noopener noreferrer">
          {license}
        </a>
      ) : (
        license
      ),
    )
  }
  if (parts.length === 0) return null
  return (
    <p className={styles.credit}>
      {prefix}:{' '}
      {parts.map((part, index) => (
        <span key={index}>
          {index > 0 && ' · '}
          {part}
        </span>
      ))}
    </p>
  )
}
