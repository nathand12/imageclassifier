// Turns whatever the user chose or dropped (files, a folder, folders inside folders) into
// a flat list of photos that can be uploaded.

import { checkPhotoFile, photoTypeOf } from './checkPhotoFile'

export type Sorted = {
  photos: File[] // pass checkPhotoFile: JPEG or PNG, at most 20 MB
  copies: number // the app's own small versions, next to the photos themselves
  skipped: number // everything else
}

// Keeps the files that can be identified and counts the rest.
export function sortPhotoFiles(files: File[]): Sorted {
  const storageFolder = files.some((file) => STORED_PHOTO.test(file.name))
  const photos: File[] = []
  let copies = 0
  let skipped = 0
  for (const file of files) {
    if (checkPhotoFile(file) !== null) skipped++
    else if (storageFolder && isSmallCopy(file.name)) copies++
    else photos.push(withType(file))
  }
  return { photos, copies, skipped }
}

// The app's own storage folder holds "<uuid>.jpg" for each photo and a 400 px version of it under
// another uuid, "<uuid>-thumb.jpg".
const STORED_PHOTO = /^[0-9a-f]{8}-[0-9a-f-]{27}\.(jpg|png)$/i
const SMALL_COPY = /^[0-9a-f]{8}-[0-9a-f-]{27}-thumb\.jpg$/i

export const isSmallCopy = (name: string): boolean => SMALL_COPY.test(name)

// A file with an empty type gets the type its name promises, so the upload says what it is.
// The copy shares the bytes of the original; nothing is read here.
function withType(file: File): File {
  if (file.type) return file
  return new File([file], file.name, { type: photoTypeOf(file), lastModified: file.lastModified })
}

// "3 files skipped: not JPEG, PNG or RAF, or over 20 MB". Empty when nothing was skipped.
export function skippedLine({ skipped, copies }: Omit<Sorted, 'photos'>): string {
  const lines: string[] = []
  if (skipped > 0) {
    const files = skipped === 1 ? '1 file' : `${skipped} files`
    lines.push(`${files} skipped: not JPEG, PNG or RAF, or over 20 MB`)
  }
  if (copies > 0) {
    lines.push(`${copies === 1 ? '1 small copy' : `${copies} small copies`} skipped`)
  }
  return lines.join('. ')
}

export type Dropped = {
  files: File[]
  folder: boolean // true when at least one folder was dropped
}

// Everything in a drop. MUST be called inside the drop handler: the browser empties
// `dataTransfer` as soon as the handler returns, so the entries are taken first and
// walked afterwards.
export function filesFromDrop(dataTransfer: DataTransfer): Promise<Dropped> {
  const plain = Array.from(dataTransfer.files ?? [])
  const entries: FileSystemEntry[] = []
  for (const item of Array.from(dataTransfer.items ?? [])) {
    // Older browsers have no webkitGetAsEntry; then the plain file list is used.
    const entry = item.kind === 'file' ? item.webkitGetAsEntry?.() : null
    if (entry) entries.push(entry)
  }
  if (entries.length === 0) return Promise.resolve({ files: plain, folder: false })
  const folder = entries.some((entry) => entry.isDirectory)
  return walkEntries(entries).then((files) => ({ files, folder }))
}

// Every file under these entries, folders first walked to the bottom. Sorted by path, so a
// folder uploads in the order a file manager shows it. A file or folder that cannot be read
// is left out.
export async function walkEntries(entries: FileSystemEntry[]): Promise<File[]> {
  const found: { path: string; file: File }[] = []

  async function walk(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      const file = await readFile(entry as FileSystemFileEntry)
      if (file) found.push({ path: entry.fullPath, file })
    } else if (entry.isDirectory) {
      for (const child of await readFolder(entry as FileSystemDirectoryEntry)) await walk(child)
    }
  }

  for (const entry of entries) await walk(entry)
  const order = new Intl.Collator(undefined, { numeric: true })
  return found.sort((a, b) => order.compare(a.path, b.path)).map((each) => each.file)
}

function readFile(entry: FileSystemFileEntry): Promise<File | null> {
  return new Promise((resolve) => entry.file(resolve, () => resolve(null)))
}

// readEntries hands out a folder in pieces (Chrome: 100 at a time). Ask until it answers
// with an empty list.
async function readFolder(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader()
  const all: FileSystemEntry[] = []
  for (;;) {
    const piece = await new Promise<FileSystemEntry[]>((resolve) =>
      reader.readEntries(resolve, () => resolve([])),
    )
    if (piece.length === 0) return all
    all.push(...piece)
  }
}
