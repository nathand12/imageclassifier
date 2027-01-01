// Fujifilm raw files (.RAF). A browser cannot show raw data, but the camera also puts a large JPEG
// of the photo in the file, with the date, the place and the rotation. The app uses that picture.
// The desktop app does the same for photo folders (desktop/src/rawPhoto.js), so a photo has the
// same content, and is known as the same photo, whichever way it comes in.

const MAGIC = 'FUJIFILMCCD-RAW '
const JPEG_AT = 84 // the position and the length of the JPEG, 4 bytes each

export const isRaw = (name: string): boolean => /\.raf$/i.test(name)

// The picture in a raw file, under the name of that file. Any other file comes back as it is, and
// so does a broken raw file, which the checks then refuse.
export async function openRaw(file: File): Promise<File> {
  if (!isRaw(file.name)) return file
  try {
    const head = new DataView(await file.slice(0, 92).arrayBuffer())
    const magic = String.fromCharCode(...new Uint8Array(head.buffer, 0, 16))
    const start = head.getUint32(JPEG_AT)
    const end = start + head.getUint32(JPEG_AT + 4)
    if (magic !== MAGIC || start < 92 || end <= start || end > file.size) return file
    // The slice shares the bytes of the file; nothing is read here.
    const picture = file.slice(start, end)
    return new File([picture], file.name, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}
