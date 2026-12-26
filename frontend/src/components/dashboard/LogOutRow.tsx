import { useEffect, useRef, useState } from 'react'
import { MessagePill } from '../ui/MessagePill'
import { PillButton } from '../ui/PillButton'
import { TextButton } from '../ui/TextButton'
import styles from './LogOutRow.module.css'

type Props = {
  unfinishedUploads: number // photos that logging out would drop; above 0 it asks first
  onLogout: () => Promise<void> // rejects when the server did not end the session
}

// "Log out". With photos still uploading it asks first, in the page like DeleteRow does.
// When the server does not answer the user stays signed in and is told so.
export function LogOutRow({ unfinishedUploads, onLogout }: Props) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const question = useRef<HTMLDivElement>(null)

  // The question goes away by itself when the last photo finishes.
  const open = asking && unfinishedUploads > 0

  // Move keyboard focus into the question when it opens, so the next Tab reaches its buttons.
  useEffect(() => {
    if (open) question.current?.focus()
  }, [open])

  async function logOut() {
    setAsking(false)
    setFailed(false)
    setBusy(true)
    try {
      await onLogout()
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }

  const photos = unfinishedUploads === 1 ? '1 photo has' : `${unfinishedUploads} photos have`
  return (
    <>
      {open ? (
        <div
          ref={question}
          className={styles.confirm}
          role="alertdialog"
          aria-label="Log out before the upload is done?"
          tabIndex={-1}
        >
          <p className={styles.question}>{photos} not finished uploading. Log out anyway?</p>
          <PillButton onClick={() => void logOut()}>Yes, log out</PillButton>
          <PillButton onClick={() => setAsking(false)}>Keep uploading</PillButton>
        </div>
      ) : (
        <TextButton
          onClick={() => (unfinishedUploads > 0 ? setAsking(true) : void logOut())}
          disabled={busy}
        >
          {busy ? 'Logging out…' : 'Log out'}
        </TextButton>
      )}
      {failed && (
        <MessagePill>That didn't work, so you are still signed in. Try again.</MessagePill>
      )}
    </>
  )
}
