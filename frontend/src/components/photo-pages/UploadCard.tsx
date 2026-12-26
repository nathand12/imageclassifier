import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { HandwrittenText } from '../ui/HandwrittenText'
import { MessagePill } from '../ui/MessagePill'
import { PictureBox } from '../ui/PictureBox'
import { StickerCard } from '../ui/StickerCard'
import { TextButton } from '../ui/TextButton'
import { CameraIcon } from '../ui/icons'
import { filesFromDrop } from './collectPhotoFiles'
import styles from './UploadCard.module.css'

type Props = {
  file: File | null // the chosen photo, null before one is chosen
  previewUrl: string | null // an object URL of `file`; Identify creates and revokes it
  busy: boolean // true while uploading: the box dims and the input is off
  message: string | null // why the file was refused or the upload failed
  note: string | null // a calm remark about the last choice: "3 files skipped: ..."
  // Files were chosen or dropped. `folder` is true when they came out of a folder.
  onChoose: (files: File[], folder: boolean) => void
}

// The big "new photo" card: the whole picture box is a label for a hidden file input,
// so clicking it, tabbing to it and dropping files or a folder on it all work.
// A second hidden input opens the browser's folder chooser.
export function UploadCard({ file, previewUrl, busy, message, note, onChoose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function handleChange(event: ChangeEvent<HTMLInputElement>, folder: boolean) {
    const chosen = Array.from(event.target.files ?? [])
    if (chosen.length > 0) onChoose(chosen, folder)
    event.target.value = '' // so choosing the same file again still fires a change
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (busy) return
    // Started right here, inside the handler: the dropped items are gone once it returns.
    void filesFromDrop(event.dataTransfer).then((dropped) => {
      if (dropped.files.length > 0) onChoose(dropped.files, dropped.folder)
    })
  }

  return (
    <StickerCard frame="cool" label="new photo">
      <label
        className={`${styles.pick} ${dragging ? styles.over : ''}`}
        onDragOver={(event) => {
          event.preventDefault() // without this the browser does not allow a drop
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={input}
          className="visually-hidden"
          type="file"
          accept="image/jpeg,image/png"
          multiple
          aria-label="Choose a photo"
          disabled={busy}
          onChange={(event) => handleChange(event, false)}
        />
        <PictureBox
          fill
          dashed={!previewUrl}
          dimmed={busy}
          className={previewUrl ? styles.preview : ''}
        >
          {previewUrl && file ? (
            <img src={previewUrl} alt={`Preview: ${file.name}`} />
          ) : (
            <span className={styles.hint}>
              <CameraIcon />
              Drop a bird photo here, or choose one
            </span>
          )}
        </PictureBox>
      </label>
      {/* React's types do not know `webkitdirectory`, so the attribute is set on the element. */}
      <input
        ref={(element) => {
          folderInput.current = element
          element?.setAttribute('webkitdirectory', '')
        }}
        className="visually-hidden"
        type="file"
        multiple
        tabIndex={-1}
        aria-label="Choose a folder of photos"
        disabled={busy}
        onChange={(event) => handleChange(event, true)}
      />
      <div className={styles.fileRow}>
        <span className={styles.fileName}>
          {file && <HandwrittenText>{file.name}</HandwrittenText>}
        </span>
        <span className={styles.choices}>
          {file && (
            <TextButton onClick={() => input.current?.click()} disabled={busy}>
              Choose another
            </TextButton>
          )}
          <TextButton onClick={() => folderInput.current?.click()} disabled={busy}>
            Choose a folder
          </TextButton>
        </span>
      </div>
      {message && <MessagePill>{message}</MessagePill>}
      {note && <MessagePill tone="status">{note}</MessagePill>}
    </StickerCard>
  )
}
