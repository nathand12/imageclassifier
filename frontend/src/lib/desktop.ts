// What the desktop app adds to the page: the photo folders on this computer (desktop/src). In a
// browser there is no such thing, and the app then keeps a full copy of each photo.

// A photo in one of the folders. `sha256` is the hash of its content and names it everywhere. Of a
// raw photo, content and size are those of the picture in it.
export type FolderPhoto = { sha256: string; name: string; size: number; lastModified: number }

export type FolderScan = {
  folders: { path: string; count: number; missing: boolean }[] // missing: a drive that is not there
  photos: FolderPhoto[] // each content once
  skipped: number // too large, or of a kind the app cannot read
}

type Desktop = {
  addFolder: () => Promise<boolean> // asks the user; false when they chose none
  addDropped: (files: File[]) => Promise<boolean> // the folders in a drop; false without any
  removeFolder: (path: string) => Promise<void>
  scan: () => Promise<FolderScan>
  onProgress: (listener: (done: number, total: number) => void) => () => void
}

// The desktop window has no title bar: the page moves it and has its buttons.
type DesktopWindow = {
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<void>
  close: () => Promise<void>
  isFilled: () => Promise<boolean> // maximized or full screen
  onFilled: (listener: (filled: boolean) => void) => () => void
}

declare global {
  interface Window {
    birdDesktop?: Desktop
    birdWindow?: DesktopWindow
  }
}

export const getDesktop = (): Desktop | null => window.birdDesktop ?? null
export const getDesktopWindow = (): DesktopWindow | null => window.birdWindow ?? null

// The original in the user's folder. The desktop app answers this address, or 404.
export const originalUrl = (sha256: string): string => `bird-photo://original/${sha256}`
