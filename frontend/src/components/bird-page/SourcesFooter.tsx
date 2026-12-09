import type { BirdView } from '../../types/view'
import styles from './SourcesFooter.module.css'

type Props = { taxonomyLine: BirdView['taxonomyLine']; sources: BirdView['sources'] }

// "Sources and credits": every data source with its license. Required attribution.
export function SourcesFooter({ taxonomyLine, sources }: Props) {
  if (!taxonomyLine && sources.length === 0) return null
  return (
    <footer className={styles.footer}>
      {taxonomyLine && <p className={styles.taxonomy}>{taxonomyLine}</p>}
      {sources.length > 0 && (
        <>
          <h2 className={styles.heading}>Sources and credits</h2>
          <ul className={styles.list}>
            {sources.map((source) => (
              <li key={`${source.name}-${source.url}`}>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noopener noreferrer">
                    {source.name}
                  </a>
                ) : (
                  source.name
                )}
                {source.license && <span> · {source.license}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </footer>
  )
}
