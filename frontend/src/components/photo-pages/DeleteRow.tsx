import { useEffect, useRef, useState } from 'react'
import { MessagePill } from '../ui/MessagePill'
import { PillButton } from '../ui/PillButton'
import { TextButton } from '../ui/TextButton'
import styles from './DeleteRow.module.css'

type Props = {
  deleting: boolean // the delete request is running
  linked: boolean // the original is in the user's own folder
  message: string | null // why a delete failed
  onDelete: () => void
}

// The page footer: "Delete photo", then an inline question to confirm (not window.confirm,
// which cannot be styled and is blocked in some browsers).
export function DeleteRow({ deleting, linked, message, onDelete }: Props) {
  const [asking, setAsking] = useState(false)
  const question = useRef<HTMLDivElement>(null)

  // Move keyboard focus into the question when it opens, so the next Tab reaches its buttons.
  useEffect(() => {
    if (asking) question.current?.focus()
  }, [asking])

  return (
    <div className={styles.row}>
      {asking ? (
        <div
          ref={question}
          className={styles.confirm}
          role="alertdialog"
          aria-label="Delete this photo?"
          tabIndex={-1}
        >
          <span className={styles.question}>
            {linked
              ? 'Remove it from the app? The photo in your folder stays.'
              : 'Delete this photo for good?'}
          </span>
          <PillButton onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Yes, delete it'}
          </PillButton>
          <PillButton onClick={() => setAsking(false)} disabled={deleting}>
            Keep it
          </PillButton>
        </div>
      ) : (
        <TextButton onClick={() => setAsking(true)}>Delete photo</TextButton>
      )}
      {message && <MessagePill>{message}</MessagePill>}
    </div>
  )
}
