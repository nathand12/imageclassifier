// The desktop window. It shows the web app that docker-compose.yaml serves, so the page and
// /api share one origin and the session and CSRF cookies work exactly as in a browser.
import { app, BrowserWindow, dialog, Menu, net, shell } from 'electron'
import path from 'node:path'

const APP_URL = new URL(process.env.BIRD_APP_URL ?? 'http://localhost:8080')
const WAITING_PAGE = path.join(import.meta.dirname, 'waiting.html')
const RETRY_MS = 2000

/** @type {BrowserWindow | null} */
let mainWindow = null

/** True once both nginx and the backend behind it answer. */
async function serverIsUp() {
  try {
    const response = await net.fetch(new URL('/api/auth/csrf', APP_URL).href, {
      credentials: 'omit',
      signal: AbortSignal.timeout(5000),
    })
    return response.ok
  } catch {
    return false
  }
}

/** Opens the app, showing the waiting page until the server answers. */
async function openApp(window) {
  let waiting = false
  while (!(await serverIsUp())) {
    if (window.isDestroyed()) return
    if (!waiting) {
      waiting = true
      await window.loadFile(WAITING_PAGE, { query: { url: APP_URL.origin } })
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
  }
  // A failed load is handled by did-fail-load below.
  if (!window.isDestroyed()) await window.loadURL(APP_URL.href).catch(() => {})
}

function openInBrowser(url) {
  const { protocol } = new URL(url)
  if (protocol === 'https:' || protocol === 'http:') shell.openExternal(url)
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    title: 'Bird Classifier',
    autoHideMenuBar: true,
  })
  const { webContents } = window
  mainWindow = window
  window.on('closed', () => {
    mainWindow = null
  })

  // Links to photo credits and data sources open in the user's own browser.
  webContents.setWindowOpenHandler(({ url }) => {
    openInBrowser(url)
    return { action: 'deny' }
  })

  // The window only ever shows the app. This also stops a photo dropped outside the upload
  // area from replacing the page.
  webContents.on('will-navigate', (event) => {
    if (new URL(event.url).origin === APP_URL.origin) return
    event.preventDefault()
    openInBrowser(event.url)
  })

  // Electron shows no question of its own when a page objects to closing (an upload is still
  // running); without this the window would simply refuse to close.
  webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      type: 'question',
      message: 'Photos are still uploading',
      detail: 'If you leave now, the rest of the batch will not be uploaded.',
      buttons: ['Stay', 'Leave'],
      defaultId: 0,
      cancelId: 0,
    })
    if (choice === 1) event.preventDefault() // here this means: ignore the page's objection
  })

  // The server went away between the check and the load, or before a reload.
  const ERR_ABORTED = -3
  webContents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== ERR_ABORTED) openApp(window)
  })

  // Back and forward buttons on a mouse (Windows and Linux).
  window.on('app-command', (_event, command) => {
    if (command === 'browser-backward') webContents.navigationHistory.goBack()
    if (command === 'browser-forward') webContents.navigationHistory.goForward()
  })

  openApp(window)
}

/** The default menu, plus the Back and Forward a browser would provide. */
function createMenu() {
  const history = () => mainWindow?.webContents.navigationHistory
  const mac = process.platform === 'darwin'
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: mac ? 'Cmd+[' : 'Alt+Left', click: () => history()?.goBack() },
        {
          label: 'Forward',
          accelerator: mac ? 'Cmd+]' : 'Alt+Right',
          click: () => history()?.goForward(),
        },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ])
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore()
    mainWindow?.focus()
  })

  app.on('web-contents-created', (_event, contents) => {
    // The app needs no camera, location, notifications and so on.
    contents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    )
  })

  app.on('activate', () => {
    if (!mainWindow) createWindow()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  // Not a top-level await: Electron only becomes ready after this file has finished running.
  app.whenReady().then(() => {
    Menu.setApplicationMenu(createMenu())
    createWindow()
  })
}
