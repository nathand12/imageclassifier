// The photo folders of the desktop app: what is in them, which photos are new, and which ones the
// app still keeps a copy of. Does nothing in a browser.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { knownPhotos, linkPhoto } from '../api/photos'
import { isSmallCopy } from '../components/photo-pages/collectPhotoFiles'
import { getDesktop, type FolderPhoto, type FolderScan } from '../lib/desktop'
import { loadSkippedPhotos } from '../lib/storage'
import type { KnownPhoto } from '../types/api'

export type Progress = { done: number; total: number }

export type PhotoFolders = {
  available: boolean // false in a browser
  folders: FolderScan['folders']
  photoCount: number
  skipped: number // files in the folders that the app cannot use
  looking: Progress | null // reading the folders
  fresh: FolderPhoto[] // not identified yet
  copies: { count: number; bytes: number } // photos that are in a folder and in the app
  removing: Progress | null // taking the app's copies away
  message: string | null
  // Asks for a folder, or takes the ones in a drop. Answers with the new photos.
  add: (dropped?: File[]) => Promise<FolderPhoto[]>
  remove: (path: string) => Promise<void>
  removeCopies: () => Promise<void>
}

type Found = { scan: FolderScan; known: KnownPhoto[] }

const NOTHING: Found = { scan: { folders: [], photos: [], skipped: 0 }, known: [] }

function freshOf({ scan, known }: Found): FolderPhoto[] {
  const skip = new Set([...known.map((photo) => photo.sha256), ...loadSkippedPhotos()])
  return scan.photos.filter((photo) => !skip.has(photo.sha256))
}

async function readFolders(desktop: ReturnType<typeof getDesktop>): Promise<Found> {
  if (!desktop) return NOTHING
  const scan = await desktop.scan()
  // The app's own storage folder also holds small versions of the photos.
  const photos = scan.photos.filter((photo) => !isSmallCopy(photo.name))
  const known = await knownPhotos(photos.map((photo) => photo.sha256))
  return { scan: { ...scan, photos }, known }
}

// Looks again when `reason` changes, for example because a batch of uploads has finished.
export function usePhotoFolders(reason: string): PhotoFolders {
  const [desktop] = useState(getDesktop)
  const [found, setFound] = useState(NOTHING)
  const [looking, setLooking] = useState<Progress | null>(null)
  const [removing, setRemoving] = useState<Progress | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const look = useCallback(
    (): Promise<Found> =>
      readFolders(desktop)
        .then((next) => {
          setFound(next)
          return next
        })
        .catch(() => {
          setMessage("Your photo folders didn't load. Try again later.")
          return NOTHING
        })
        .finally(() => setLooking(null)),
    [desktop],
  )

  useEffect(() => {
    void look()
  }, [look, reason])

  useEffect(
    () => desktop?.onProgress((done, total) => setLooking(done < total ? { done, total } : null)),
    [desktop],
  )

  const { scan } = found
  const { fresh, copies } = useMemo(() => {
    const sizes = new Map(found.scan.photos.map((photo) => [photo.sha256, photo.size]))
    const kept = found.known.filter((photo) => !photo.linked)
    const bytes = kept.reduce((sum, photo) => sum + (sizes.get(photo.sha256) ?? 0), 0)
    return { fresh: freshOf(found), copies: { count: kept.length, bytes } }
  }, [found])

  async function add(dropped?: File[]) {
    if (!(await (dropped ? desktop?.addDropped(dropped) : desktop?.addFolder()))) return []
    setMessage(null)
    return freshOf(await look())
  }

  async function remove(path: string) {
    await desktop?.removeFolder(path)
    await look()
  }

  async function removeCopies() {
    const kept = found.known.filter((photo) => !photo.linked)
    let failed = 0
    setMessage(null)
    for (const [done, photo] of kept.entries()) {
      setRemoving({ done, total: kept.length })
      try {
        await linkPhoto(photo.id, photo.sha256)
      } catch {
        failed++
      }
    }
    setRemoving(null)
    if (failed > 0) {
      const photos = failed === 1 ? '1 photo keeps its' : `${failed} photos keep their`
      setMessage(`${photos} copy in the app, for example because it is not identified yet.`)
    }
    await look()
  }

  return {
    available: desktop !== null,
    folders: scan.folders,
    photoCount: scan.photos.length,
    skipped: scan.skipped,
    looking,
    fresh,
    copies,
    removing,
    message,
    add,
    remove,
    removeCopies,
  }
}
