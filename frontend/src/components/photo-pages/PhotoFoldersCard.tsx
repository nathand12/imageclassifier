import type { PhotoFolders, Progress } from '../../hooks/usePhotoFolders'
import { PillButton } from '../ui/PillButton'
import { TextButton } from '../ui/TextButton'
import styles from './PhotoFoldersCard.module.css'

type Props = {
  folders: PhotoFolders
  busy: boolean // photos are being identified
  onAdd: () => void
  onIdentify: () => void // the new photos in the folders
}

const photos = (count: number) => (count === 1 ? '1 photo' : `${count} photos`)

function size(bytes: number): string {
  const mb = bytes / 1024 / 1024
  return mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(mb))} MB`
}

// The desktop app's photo folders. Photos in them stay where they are; the app only reads them.
export function PhotoFoldersCard({ folders, busy, onAdd, onIdentify }: Props) {
  const { looking, removing, fresh, copies } = folders
  const working = looking !== null || removing !== null
  return (
    <section className={styles.card} aria-label="Photo folders">
      <h2 className={styles.label}>PHOTO FOLDERS</h2>
      <p className={styles.text}>
        Your photos stay in your folder. The app reads them there and keeps only small previews.
      </p>
      {folders.folders.length > 0 && (
        <ul className={styles.list}>
          {folders.folders.map(({ path, count, missing }) => (
            <li key={path} className={styles.folder}>
              <span className={styles.name} title={path}>
                {path.split(/[\\/]/).filter(Boolean).at(-1) ?? path}
              </span>
              <span>{missing ? 'not connected' : photos(count)}</span>
              <TextButton onClick={() => void folders.remove(path)} disabled={working}>
                Remove
              </TextButton>
            </li>
          ))}
        </ul>
      )}
      {!working && folders.skipped > 0 && (
        <p className={styles.text}>
          {folders.skipped === 1 ? '1 file is' : `${folders.skipped} files are`} left out: not JPEG,
          PNG or Fujifilm raw (.RAF), or over 20 MB.
        </p>
      )}
      {looking && <Working text="Looking through your photos" progress={looking} />}
      {removing && <Working text="Removing the app's copies" progress={removing} />}
      {!working && copies.count > 0 && (
        <div className={styles.offer}>
          <p className={styles.text}>
            {photos(copies.count)} in your folders {copies.count === 1 ? 'is' : 'are'} also stored
            in the app ({size(copies.bytes)}).
          </p>
          <PillButton onClick={() => void folders.removeCopies()} disabled={busy}>
            Remove the app's copies
          </PillButton>
        </div>
      )}
      <div className={styles.buttons}>
        {!working && fresh.length > 0 && !busy && (
          <PillButton selected tone="slate" onClick={onIdentify}>
            {`Identify ${fresh.length === 1 ? '1 new photo' : `${fresh.length} new photos`}`}
          </PillButton>
        )}
        <PillButton onClick={onAdd} disabled={working}>
          Add a photo folder
        </PillButton>
      </div>
      {folders.message && <p role="status">{folders.message}</p>}
    </section>
  )
}

function Working({ text, progress }: { text: string; progress: Progress }) {
  return (
    <p className={styles.text} role="status">
      {text}… {progress.done} of {progress.total}
    </p>
  )
}
