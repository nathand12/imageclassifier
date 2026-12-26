import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { PillButton } from './PillButton'
import styles from './TextDialog.module.css'

type Props = {
  title: string
  children: ReactNode
  onClose: () => void
}

// A sheet of paper over the page, for reading a longer text. Escape, "Close" and a click beside
// it close it.
export function TextDialog({ title, children, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close() // the backdrop
      }}
    >
      <div className={styles.sheet}>
        <div className={styles.head}>
          <h2 className={styles.title}>{title}</h2>
          <PillButton onClick={() => dialog.current?.close()}>Close</PillButton>
        </div>
        <div className={styles.text}>{children}</div>
      </div>
    </dialog>
  )
}
