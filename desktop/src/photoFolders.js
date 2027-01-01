// The photo folders the user added. The app only reads them: it finds the photos, knows each one by
// the SHA-256 of its content (so a moved or renamed photo is still the same one), and shows the
// original from there. Of a raw photo that content is the JPEG inside it (see rawPhoto.js).
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { isRaw, pictureIn } from './rawPhoto.js'

const MAX_BYTES = 20 * 1024 * 1024 // the backend's limit
const PHOTO = /\.(jpe?g|png|raf)$/i
// Photos the app cannot read. They are counted, so the user knows that they are left out.
const OTHER = /\.(heic|heif|tiff?|webp|avif|cr2|cr3|nef|nrw|arw|dng|orf|rw2|pef|srw)$/i
const RESCAN_MS = 30_000 // how often a photo that is not at its place may start a new search

export class PhotoFolders {
  #file // where the list is kept
  #folders = []
  #known = new Map() // path -> { size, modified, sha256, picture: its bytes, for a raw photo }
  #running = null // the scan that is going on
  #lastSearch = 0

  constructor(file) {
    this.#file = file
  }

  async load() {
    try {
      const saved = JSON.parse(await readFile(this.#file, 'utf8'))
      this.#folders = saved.folders
      this.#known = new Map(Object.entries(saved.photos))
    } catch {
      // The first start, or a damaged file: begin with no folders. Adding one again finds everything.
    }
  }

  async #save() {
    const text = JSON.stringify({ folders: this.#folders, photos: Object.fromEntries(this.#known) })
    await writeFile(`${this.#file}.part`, text)
    await rename(`${this.#file}.part`, this.#file)
  }

  async add(folder) {
    if (!this.#folders.includes(folder)) this.#folders.push(folder)
    await this.#save()
  }

  async remove(folder) {
    this.#folders = this.#folders.filter((each) => each !== folder)
    for (const file of this.#known.keys()) {
      if (!this.#folders.some((each) => isInside(file, each))) this.#known.delete(file)
    }
    await this.#save()
  }

  /**
   * Looks through all folders. Only new and changed files are read.
   * @param {(done: number, total: number) => void} onProgress
   */
  scan(onProgress = () => {}) {
    // One after the other: a folder may have been added since the running scan began.
    const before = this.#running ?? Promise.resolve()
    const run = before.catch(() => {}).then(() => this.#scan(onProgress))
    this.#running = run
    return run
  }

  async #scan(onProgress) {
    const folders = []
    const photos = new Map() // by content: the same photo in two places counts once
    const unread = []
    let skipped = 0

    for (const folder of this.#folders) {
      const files = await listPhotos(folder)
      if (files === null) {
        folders.push({ path: folder, count: 0, missing: true })
        continue // a drive that is not plugged in: keep what is known about it
      }
      const present = new Set(files)
      for (const file of this.#known.keys()) {
        if (isInside(file, folder) && !present.has(file)) this.#known.delete(file)
      }
      const usable = new Map() // path -> stat
      for (const file of files) {
        const info = OTHER.test(file) ? null : await stat(file).catch(() => null)
        // Only the picture in a raw file has to fit, which hashFile checks.
        if (!info || info.size === 0 || (info.size > MAX_BYTES && !isRaw(file))) skipped++
        else usable.set(file, info)
      }
      dropRawTwins(usable)
      folders.push({ path: folder, count: usable.size, missing: false })
      for (const [file, info] of usable) {
        const known = this.#known.get(file)
        const same = known?.size === info.size && known.modified === info.mtimeMs
        if (same) addPhoto(photos, file, known)
        else unread.push({ file, size: info.size, modified: info.mtimeMs })
      }
    }

    let done = 0
    for (const { file, size, modified } of unread) {
      onProgress(done, unread.length)
      try {
        const entry = { size, modified, ...(await hashFile(file)) }
        this.#known.set(file, entry)
        addPhoto(photos, file, entry)
      } catch {
        skipped++ // it cannot be read, or it is gone again
      }
      done++
    }
    await this.#save()
    return { folders, photos: [...photos.values()], skipped }
  }

  /** The path of the photo with this content, or null when no folder has it right now. */
  async find(sha256) {
    const found = await this.#findKnown(sha256)
    if (found || this.#folders.length === 0) return found
    if (Date.now() - this.#lastSearch < RESCAN_MS) return null
    this.#lastSearch = Date.now()
    await this.scan() // it may have been moved or renamed
    return this.#findKnown(sha256)
  }

  async #findKnown(sha256) {
    for (const [file, known] of this.#known) {
      if (known.sha256 !== sha256) continue
      const info = await stat(file).catch(() => null)
      if (info?.size === known.size && info.mtimeMs === known.modified) return file
    }
    return null
  }
}

function addPhoto(photos, file, { size, modified, sha256, picture = size }) {
  if (photos.has(sha256)) return
  photos.set(sha256, { sha256, name: path.basename(file), size: picture, lastModified: modified })
}

/** A camera set to RAW + JPEG saves every photo twice, side by side. The JPEG stands for both. */
function dropRawTwins(files) {
  const nameOf = (file) => file.slice(0, -path.extname(file).length).toLowerCase()
  const others = new Set([...files.keys()].filter((file) => !isRaw(file)).map(nameOf))
  for (const file of files.keys()) {
    if (isRaw(file) && others.has(nameOf(file))) files.delete(file)
  }
}

function isInside(file, folder) {
  const relative = path.relative(folder, file)
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

/** Every photo in a folder and the folders in it; null when the folder cannot be read. */
async function listPhotos(folder) {
  let entries
  try {
    entries = await readdir(folder, { withFileTypes: true })
  } catch {
    return null
  }
  const files = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue // hidden, such as the "._" files of a Mac
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) files.push(...((await listPhotos(full)) ?? []))
    else if (entry.isFile() && (PHOTO.test(entry.name) || OTHER.test(entry.name))) files.push(full)
  }
  return files
}

async function hashFile(file) {
  const part = isRaw(file) ? await pictureIn(file) : undefined
  const picture = part && part.end - part.start + 1
  if (picture > MAX_BYTES) throw new Error('The picture is too large')
  const hash = createHash('sha256')
  await pipeline(createReadStream(file, part), hash)
  return { sha256: hash.digest('hex'), picture }
}
