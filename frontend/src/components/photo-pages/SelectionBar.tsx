import { useState } from 'react'
import { errorMessage } from '../../api/http'
import { groupPhotos, listGroups, ungroupPhotos } from '../../api/photos'
import { isIn, type Period } from '../../lib/uploadTime'
import type { PhotoSelection } from '../../hooks/usePhotoSelection'
import type { PhotoSummary } from '../../types/api'
import { MessagePill } from '../ui/MessagePill'
import { PillButton } from '../ui/PillButton'
import styles from './SelectionBar.module.css'

type Props = {
  selection: PhotoSelection
  onPage: PhotoSummary[] // the photos on this page, for "Select page"
  total: number // cards on all pages
  loadAll: () => Promise<PhotoSummary[]> // the cards on all pages
  uploaded: Period | null // the page shows only photos uploaded then
  // answers why it failed
  onDelete: (photos: PhotoSummary[], onProgress: (done: number) => void) => Promise<string | null>
  onGrouped: () => Promise<void> // the groups changed: load the photos and sightings again
}

// Groups are picked as a whole: this answers all of their photos. A photo of the group that was
// uploaded at another time than the user asked for is left out: it is not on the page.
async function withGroups(cards: PhotoSummary[], uploaded: Period | null): Promise<PhotoSummary[]> {
  const whole = await Promise.all(
    cards.map(async (card) => {
      if (card.group_size === 1 || !card.group_id) return [card]
      const { items } = await listGroups({ group: card.group_id, page: 1, limit: 1 })
      return items[0]?.photos ?? [card]
    }),
  )
  return whole.flat().filter((photo) => !uploaded || isIn(uploaded, photo.uploaded_at))
}

const photosText = (count: number) => (count === 1 ? '1 photo' : `${count} photos`)

// What can be done with the picked photos. It stays in view at the bottom of the page.
export function SelectionBar(props: Props) {
  const { selection, onPage, total, loadAll, uploaded, onDelete, onGrouped } = props
  const { photos } = selection
  const [asked, setAsked] = useState<{ what: 'delete'; count: number } | null>(null)
  const [doomed, setDoomed] = useState<PhotoSummary[]>([]) // the question to delete is about these
  const [gone, setGone] = useState(0) // how many of those are deleted
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // A question is about the photos that were picked then.
  const asking = asked && asked.count === photos.length ? asked.what : null
  const grouped = photos.some((photo) => photo.group_size > 1)
  const count = photos.reduce((sum, photo) => sum + photo.group_size, 0)
  const linked = doomed.filter((photo) => photo.linked_sha256).length

  async function run(work: () => Promise<string | null>) {
    setBusy(true)
    setMessage(null)
    try {
      setMessage(await work())
    } catch (error) {
      setMessage(errorMessage(error, "That didn't save. Try again."))
    } finally {
      setBusy(false)
      setAsked(null)
    }
  }

  const ids = photos.map((photo) => photo.id)
  const group = () =>
    run(async () => {
      await groupPhotos(ids, null)
      selection.clear()
      await onGrouped()
      return `${photosText(count)} grouped. Each bird on them counts once.`
    })
  const ungroup = () =>
    run(async () => {
      await ungroupPhotos(ids)
      selection.clear()
      await onGrouped()
      return 'Each photo counts on its own again.'
    })

  async function selectAll() {
    setBusy(true)
    setMessage(null)
    try {
      selection.add(await loadAll())
    } catch (error) {
      setMessage(errorMessage(error, "The photos didn't load. Try again."))
    } finally {
      setBusy(false)
    }
  }

  async function askToDelete() {
    setBusy(true)
    setMessage(null)
    try {
      setDoomed(await withGroups(photos, uploaded))
      setGone(0)
      setAsked({ what: 'delete', count: photos.length })
    } catch (error) {
      setMessage(errorMessage(error, "The groups didn't load. Try again."))
    } finally {
      setBusy(false)
    }
  }

  let where = 'This cannot be undone.'
  if (linked === doomed.length) where = 'The photos in your folder stay.'
  else if (linked > 0) where = `Only the ${linked} from your folder stay there.`

  return (
    <section className={styles.bar} aria-label="Selected photos">
      {message && photos.length > 0 && <MessagePill>{message}</MessagePill>}
      {asking === 'delete' && (
        <div className={styles.row}>
          <p className={styles.text}>
            Delete {photosText(doomed.length)}? {where}
          </p>
          <PillButton onClick={() => void run(() => onDelete(doomed, setGone))} disabled={busy}>
            {busy ? `Deleting ${gone} of ${doomed.length}…` : 'Yes, delete'}
          </PillButton>
          <PillButton onClick={() => setAsked(null)} disabled={busy}>
            Keep
          </PillButton>
        </div>
      )}
      {asking === null && (
        <div className={styles.row}>
          <p className={styles.text} role="status">
            {photos.length === 0
              ? (message ?? 'Click photos to pick them, Shift-click for a row.')
              : `${photosText(count)} selected`}
          </p>
          <PillButton disabled={busy || photos.length < 2} onClick={() => void group()}>
            Group
          </PillButton>
          {grouped && (
            <PillButton onClick={() => void ungroup()} disabled={busy}>
              Ungroup
            </PillButton>
          )}
          <PillButton disabled={busy || photos.length === 0} onClick={() => void askToDelete()}>
            Delete
          </PillButton>
          <PillButton onClick={() => selection.add(onPage)} disabled={busy}>
            Select page
          </PillButton>
          {total > onPage.length && (
            <PillButton onClick={() => void selectAll()} disabled={busy}>
              Select all {total}
            </PillButton>
          )}
          <PillButton onClick={selection.clear} disabled={busy || photos.length === 0}>
            Clear
          </PillButton>
          <PillButton onClick={selection.stop} disabled={busy}>
            Done
          </PillButton>
        </div>
      )}
    </section>
  )
}
