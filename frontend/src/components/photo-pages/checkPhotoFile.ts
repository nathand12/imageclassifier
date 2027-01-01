// The checks Identify makes before it uploads. The backend checks again.
// A raw photo has gone through openRaw before, so it is a JPEG here.

const MAX_BYTES = 20 * 1024 * 1024 // 20 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png']
const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}

// The file's type. Some browsers leave it empty for files that come out of a dropped folder;
// then (and only then) the end of the name decides.
export function photoTypeOf(file: File): string {
  if (file.type) return file.type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return TYPE_BY_EXTENSION[extension] ?? ''
}

// Returns a sentence for the user when the file is refused, or null when it is fine.
export function checkPhotoFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(photoTypeOf(file))) {
    return 'Only JPEG, PNG and Fujifilm raw (.RAF) photos can be identified.'
  }
  if (file.size > MAX_BYTES) return 'That file is larger than 20 MB.'
  return null
}
