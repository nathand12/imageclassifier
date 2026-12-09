import { useLayoutEffect, useRef, useState } from 'react'
import styles from './ClampedText.module.css'

type Props = { text: string }

// A paragraph that shows 4 lines. "Show more" appears only when the text does not fit.
export function ClampedText({ text }: Props) {
  const paragraph = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)

  // While clamped, the browser hides the extra lines, so scrollHeight (all lines) is taller
  // than clientHeight (4 lines) exactly when something is cut off. Measure again on resize.
  useLayoutEffect(() => {
    if (expanded) return
    function measure() {
      const element = paragraph.current
      if (element) setOverflowing(element.scrollHeight > element.clientHeight + 1)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [text, expanded])

  return (
    <div className={styles.wrap}>
      <p ref={paragraph} className={`${styles.text} ${expanded ? '' : styles.clamped}`}>
        {text}
      </p>
      {(overflowing || expanded) && (
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}
