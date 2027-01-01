// /identify. Neutral colors. Choose a photo, upload it, then go to its Photo notes.
// Choosing several photos or a folder starts a folder upload instead. Both uploads (`single`
// and `uploads`) live in SignedInApp, so they keep running when this page closes.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import type { SingleUpload } from '../../hooks/useSingleUpload'
import type { PhotoFolders } from '../../hooks/usePhotoFolders'
import type { UploadQueue } from '../../hooks/useUploadQueue'
import type { FolderPhoto } from '../../lib/desktop'
import { openRaw } from '../../lib/rawPhoto'
import { loadPlace, savePlace } from '../../lib/storage'
import { countUploads, uploadAnnouncement } from '../../lib/uploadQueue'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageColumns } from '../ui/PageColumns'
import { BatchUploadCard } from './BatchUploadCard'
import { checkPhotoFile } from './checkPhotoFile'
import { skippedLine, sortPhotoFiles } from './collectPhotoFiles'
import { DuplicateNote } from './DuplicateNote'
import { HowItWorksCard } from './HowItWorksCard'
import { IdentifyActions } from './IdentifyActions'
import { PhotoFoldersCard } from './PhotoFoldersCard'
import { PhotoPlaceCard } from './PhotoPlaceCard'
import { PhotoTipCard } from './PhotoTipCard'
import { RecentPhotosCard } from './RecentPhotosCard'
import { UploadCard } from './UploadCard'

export type Props = {
  single: SingleUpload // the one photo in the big box
  uploads: UploadQueue // the folder upload queue
  folders: PhotoFolders // the photo folders of the desktop app
}

const NO_PHOTOS = 'No JPEG, PNG or RAF photos in there.'

export function Identify({ single, uploads, folders }: Props) {
  const navigate = useNavigate()
  const { file: chosen, busy } = single
  const [message, setMessage] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(() =>
    single.photo ? `${single.photo.original_name} is done. Find it in My photos.` : null,
  )
  const [waiting, setWaiting] = useState(busy) // open the photo as soon as it is done
  const [place, setPlace] = useState<string | null>(loadPlace) // where the photos were taken
  const [reveal, setReveal] = useState(0) // counts the times photos were added to the queue

  // The answer is in. If the user watched it here (or came back while it was running), open
  // its Photo notes. If it finished while another page was open, only say so.
  const { photo, reset } = single
  useEffect(() => {
    if (!photo) return
    reset()
    if (!waiting) return
    navigate('/photos', { replace: true }) // back leads to the photos, not to an empty upload page
    navigate(`/photos/${photo.id}`)
  }, [photo, reset, waiting, navigate])

  // One photo: check it and show its preview. The upload waits for "IDENTIFY IT.".
  function pick(file: File) {
    if (busy) return
    setNote(null)
    const refusal = checkPhotoFile(file)
    if (refusal) {
      setMessage(refusal) // the previous choice (if any) stays
      return
    }
    setMessage(null)
    single.choose(file)
  }

  // Whatever was chosen or dropped. One file goes the single way above. Several files, or
  // anything out of a folder, go to the queue, which starts by itself.
  async function choose(chosenFiles: File[], folder: boolean) {
    if (busy) return
    const files = await Promise.all(chosenFiles.map(openRaw))
    if (files.length === 1 && !folder) {
      pick(files[0])
      return
    }
    const sorted = sortPhotoFiles(files)
    const { photos } = sorted
    if (photos.length === 0) {
      setNote(null)
      setMessage(NO_PHOTOS)
      return
    }
    if (photos.length === 1 && !folder) {
      pick(photos[0])
      setNote(skippedLine(sorted) || null)
      return
    }
    const added = uploads.add(photos, place)
    if (added > 0) setReveal((n) => n + 1)
    const already = photos.length - added
    const lines = [skippedLine(sorted), already > 0 ? `${already} already in the list` : ''].filter(
      Boolean,
    )
    setMessage(null)
    setNote(lines.join('. ') || null)
  }

  function identifyLinked(photos: FolderPhoto[]) {
    if (uploads.add(photos, place) > 0) setReveal((n) => n + 1)
  }

  const addFolder = (dropped?: File[]) => void folders.add(dropped).then(identifyLinked)

  function identify() {
    setMessage(null)
    setNote(null)
    setWaiting(true)
    single.start(place)
  }

  const counts = useMemo(() => countUploads(uploads.items), [uploads.items])
  const uploaded = counts.identified + counts.unanswered

  return (
    <>
      <HeaderStrip title="Identify · new photo" documentTitle="Identify" />
      <PageColumns
        left={
          <>
            <UploadCard
              file={chosen}
              previewUrl={single.previewUrl}
              busy={busy}
              message={message ?? single.error}
              note={note}
              onChoose={(files, folder) => void choose(files, folder)}
              onAddFolder={folders.available ? addFolder : undefined}
            />
            {single.duplicateOf !== null && (
              <DuplicateNote
                photoId={single.duplicateOf}
                onKeepBoth={() => {
                  setWaiting(true)
                  single.keepBoth()
                }}
                onSkip={reset}
              />
            )}
            <PhotoPlaceCard
              place={place}
              disabled={busy}
              onChange={(next) => {
                setPlace(next)
                savePlace(next)
              }}
            />
            <IdentifyActions
              canIdentify={chosen !== null && single.duplicateOf === null}
              busy={busy}
              onIdentify={identify}
              onPick={pick}
            />
            {counts.total > 0 && <BatchUploadCard uploads={uploads} reveal={reveal} />}
          </>
        }
        right={
          <>
            {folders.available ? (
              <PhotoFoldersCard
                folders={folders}
                busy={uploads.running}
                onAdd={() => addFolder()}
                onIdentify={() => identifyLinked(folders.fresh)}
              />
            ) : (
              <HowItWorksCard />
            )}
            <PhotoTipCard />
            <RecentPhotosCard reloadKey={uploaded} />
          </>
        }
      />
      <LiveRegion message={uploadAnnouncement(counts, uploads.stopped)} />
    </>
  )
}
