// /identify. Neutral colors. Choose a photo, upload it, then go to its Photo notes.
// Choosing several photos or a folder starts a folder upload instead: the queue (`uploads`)
// lives in SignedInApp, so it keeps running when this page closes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage, isAbortError } from '../../api/http'
import { uploadPhoto } from '../../api/photos'
import type { UploadQueue } from '../../hooks/useUploadQueue'
import { countUploads, uploadAnnouncement } from '../../lib/uploadQueue'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageColumns } from '../ui/PageColumns'
import { BatchUploadCard } from './BatchUploadCard'
import { checkPhotoFile } from './checkPhotoFile'
import { skippedLine, sortPhotoFiles } from './collectPhotoFiles'
import { HowItWorksCard } from './HowItWorksCard'
import { IdentifyActions } from './IdentifyActions'
import { PhotoTipCard } from './PhotoTipCard'
import { RecentPhotosCard } from './RecentPhotosCard'
import { UploadCard } from './UploadCard'

export type Props = {
  uploads: UploadQueue // the folder upload queue
}

// The chosen file and the address of its preview picture, kept together.
type Chosen = { file: File; previewUrl: string }

const NO_PHOTOS = 'No JPEG or PNG photos in there.'

export function Identify({ uploads }: Props) {
  const navigate = useNavigate()
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reveal, setReveal] = useState(0) // counts the times photos were added to the queue
  const upload = useRef<AbortController | null>(null)

  // A preview address keeps its picture in memory until it is revoked: do that when it is
  // replaced and when the page closes.
  const previewUrl = chosen?.previewUrl ?? null
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  // Leaving the page cancels a single upload that is still running (not the folder upload).
  useEffect(() => () => upload.current?.abort(), [])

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
    setChosen({ file, previewUrl: URL.createObjectURL(file) })
  }

  // Whatever was chosen or dropped. One file goes the single way above. Several files, or
  // anything out of a folder, go to the queue, which starts by itself.
  function choose(files: File[], folder: boolean) {
    if (busy) return
    if (files.length === 1 && !folder) {
      pick(files[0])
      return
    }
    const { photos, skipped } = sortPhotoFiles(files)
    if (photos.length === 0) {
      setNote(null)
      setMessage(NO_PHOTOS)
      return
    }
    if (photos.length === 1 && !folder) {
      pick(photos[0])
      setNote(skippedLine(skipped) || null)
      return
    }
    const added = uploads.add(photos)
    if (added > 0) setReveal((n) => n + 1)
    const already = photos.length - added
    const lines = [
      skippedLine(skipped),
      already > 0 ? `${already} already in the list` : '',
    ].filter(Boolean)
    setMessage(null)
    setNote(lines.join('. ') || null)
  }

  async function identify() {
    if (!chosen || busy) return
    const controller = new AbortController()
    upload.current = controller
    setBusy(true)
    setMessage(null)
    try {
      const photo = await uploadPhoto(chosen.file, controller.signal)
      navigate(`/photos/${photo.id}`)
    } catch (error) {
      if (isAbortError(error)) return
      setMessage(errorMessage(error, "That didn't upload. Try again."))
      setBusy(false) // the chosen file stays, so a retry is one click
    }
  }

  const counts = useMemo(() => countUploads(uploads.items), [uploads.items])
  const uploaded = counts.identified + counts.unanswered

  return (
    <>
      <HeaderStrip title="Identify · new photo" />
      <PageColumns
        left={
          <>
            <UploadCard
              file={chosen?.file ?? null}
              previewUrl={previewUrl}
              busy={busy}
              message={message}
              note={note}
              onChoose={choose}
            />
            <IdentifyActions
              canIdentify={chosen !== null}
              busy={busy}
              onIdentify={() => void identify()}
              onPick={pick}
            />
            {counts.total > 0 && <BatchUploadCard uploads={uploads} reveal={reveal} />}
          </>
        }
        right={
          <>
            <HowItWorksCard />
            <PhotoTipCard />
            <RecentPhotosCard reloadKey={uploaded} />
          </>
        }
      />
      <LiveRegion message={uploadAnnouncement(counts, uploads.stopped)} />
    </>
  )
}
