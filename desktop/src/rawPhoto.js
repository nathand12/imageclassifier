// Fujifilm raw files (.RAF). A web page cannot show raw data, but the camera also puts a large JPEG
// of the photo in the file, with the date, the place and the rotation. The app uses that picture.
import { open } from 'node:fs/promises'

const RAW = /\.raf$/i
const MAGIC = 'FUJIFILMCCD-RAW '
const JPEG_AT = 84 // the position and the length of the JPEG, 4 bytes each

export const isRaw = (file) => RAW.test(file)

/** Where the picture is in a raw file: the first and the last byte. Throws when there is none. */
export async function pictureIn(file) {
  const handle = await open(file)
  try {
    const { buffer: head, bytesRead } = await handle.read(Buffer.alloc(92), 0, 92, 0)
    if (bytesRead < 92 || head.toString('latin1', 0, 16) !== MAGIC) throw new Error('Not a RAF file')
    const start = head.readUInt32BE(JPEG_AT)
    const end = start + head.readUInt32BE(JPEG_AT + 4) - 1
    if (start < 92 || end <= start || end >= (await handle.stat()).size) {
      throw new Error('No picture in the RAF file')
    }
    return { start, end }
  } finally {
    await handle.close()
  }
}
