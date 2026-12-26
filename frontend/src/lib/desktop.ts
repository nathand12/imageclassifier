// What the desktop app adds to the page: the photo folders on this computer (desktop/src). In a
// browser there is no such thing, and the app then keeps a full copy of each photo.

// A photo in one of the folders. `sha256` is the hash of its content and names it everywhere.
export type FolderPhoto = { sha256: string; name: string; size: number; lastModified: number }

export type FolderScan = {
  folders: { path: string; count: number; missing: boolean }[] // missing: a drive that is not there
  photos: FolderPhoto[] // each content once
  skipped: number // too large, or not readable
}

type Desktop = {
  addFolder: () => Promise<boolean> // asks the user; false when they chose none
  addDropped: (files: File[]) => Promise<boolean> // the folders in a drop; false without any
  removeFolder: (path: string) => Promise<void>
  scan: () => Promise<FolderScan>
  onProgress: (listener: (done: number, total: number) => void) => () => void
}

declare global {
  interface Window {
    birdDesktop?: Desktop
  }
}

export const getDesktop = (): Desktop | null => window.birdDesktop ?? null

// The original in the user's folder. The desktop app answers this address, or 404.
export const originalUrl = (sha256: string): string => `bird-photo://original/${sha256}`
