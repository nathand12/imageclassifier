import { useEffect } from 'react'
import { useBack } from '../../hooks/useBack'
import styles from './HeaderStrip.module.css'

type Props = {
  title: string // shown in spaced capitals: "FIELD NOTES · AMERICAN ROBIN"
  documentTitle?: string // browser tab title; defaults to `title` in normal case
}

// The way back to the page before this one, and the strip across the top of a page. It holds the page's ONE <h1>, and also sets the tab title.
// (After a route change the frame moves focus to this h1; tabIndex -1 makes that possible.)
export function HeaderStrip({ title, documentTitle }: Props) {
  const { back, setTitle } = useBack()
  const name = documentTitle ?? title
  useEffect(() => {
    document.title = `${name} · Bird Classifier`
    setTitle(name)
  }, [name, setTitle])

  return (
    <div className={styles.head}>
      {back && (
        <button
          type="button"
          className={styles.back}
          aria-label={`Back to ${back.title}`}
          onClick={back.go}
        >
          <span aria-hidden="true">‹</span>
          <span>
            Back<span className={styles.where}> to {back.title}</span>
          </span>
        </button>
      )}
      <h1 className={styles.strip} tabIndex={-1}>
        {title}
      </h1>
    </div>
  )
}
