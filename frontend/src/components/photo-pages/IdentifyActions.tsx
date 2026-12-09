import { useRef } from 'react'
import type { ChangeEvent } from 'react'
import { BadgeButton } from '../ui/BadgeButton'
import { Pill } from '../ui/Pill'
import { TextButton } from '../ui/TextButton'
import styles from './IdentifyActions.module.css'

type Props = {
  canIdentify: boolean // a file has been chosen
  busy: boolean // uploading
  onIdentify: () => void
  onPick: (file: File) => void // a photo was taken with the camera
}

// The "IDENTIFY IT." badge, and on touch devices a pill with a "Take photo" button.
export function IdentifyActions({ canIdentify, busy, onIdentify, onPick }: Props) {
  const camera = useRef<HTMLInputElement>(null)

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const taken = event.target.files?.[0]
    if (taken) onPick(taken)
    event.target.value = ''
  }

  return (
    <div className={styles.row}>
      <BadgeButton color="slate" onClick={onIdentify} busy={busy} disabled={!canIdentify}>
        {busy ? 'IDENTIFYING…' : 'IDENTIFY IT.'}
      </BadgeButton>
      <span className={styles.takePhoto}>
        <Pill>
          {/* capture="environment" opens the back camera on a phone */}
          <input
            ref={camera}
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            aria-label="Take a photo"
            disabled={busy}
            onChange={handleChange}
          />
          <TextButton onClick={() => camera.current?.click()} disabled={busy}>
            Take photo
          </TextButton>
        </Pill>
      </span>
    </div>
  )
}
