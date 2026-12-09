import { useEffect } from 'react'
import styles from './HeaderStrip.module.css'

type Props = {
  title: string // shown in spaced capitals: "FIELD NOTES · AMERICAN ROBIN"
  documentTitle?: string // browser tab title; defaults to `title` in normal case
}

// The strip across the top of a page. It holds the page's ONE <h1>, and also sets the tab title.
// (After a route change the frame moves focus to this h1; tabIndex -1 makes that possible.)
export function HeaderStrip({ title, documentTitle }: Props) {
  useEffect(() => {
    document.title = `${documentTitle ?? title} · Bird Classifier`
  }, [title, documentTitle])

  return (
    <h1 className={styles.strip} tabIndex={-1}>
      {title}
    </h1>
  )
}
