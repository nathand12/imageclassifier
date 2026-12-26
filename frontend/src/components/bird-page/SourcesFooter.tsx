import { useState } from 'react'
import type { BirdView } from '../../types/view'
import { TextButton } from '../ui/TextButton'
import { TextDialog } from '../ui/TextDialog'
import styles from './SourcesFooter.module.css'

type Props = { taxonomyLine: BirdView['taxonomyLine']; sources: BirdView['sources'] }

// The last line of the page. Every data source, with its license, is one click away.
export function SourcesFooter({ taxonomyLine, sources }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <footer className={styles.footer}>
      <span className={styles.taxonomy}>{taxonomyLine}</span>
      {sources.length > 0 && (
        <TextButton onClick={() => setOpen(true)}>Sources and credits</TextButton>
      )}
      {open && (
        <TextDialog title="Sources and credits" onClose={() => setOpen(false)}>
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
        </TextDialog>
      )}
    </footer>
  )
}
