// The desktop window. It shows the web app that docker-compose.yaml serves, so the page and
// /api share one origin and the session and CSRF cookies work exactly as in a browser.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PhotoFolders } from './photoFolders.js'

const APP_URL = new URL(process.env.BIRD_APP_URL ?? 'http://localhost:8080')
const WAITING_PAGE = path.join(import.meta.dirname, 'waiting.html')
const RETRY_MS = 2000

/** @type {BrowserWindow | null} */
let mainWindow = null

const photoFolders = new PhotoFolders(path.join(app.getPath('userData'), 'photo-folders.json'))

// bird-photo://original/<sha256> is a photo in one of the user's folders. Only photos that were
// found there can be asked for, so the page can never read another file.
const PHOTO_SCHEME = 'bird-photo'
protocol.registerSchemesAsPrivileged([
  {
    scheme: PHOTO_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
])

async function servePhoto(request) {
  const sha256 = new URL(request.url).pathname.slice(1)
  const file = /^[0-9a-f]{64}$/.test(sha256) ? await photoFolders.find(sha256) : null
  if (!file) return new Response(null, { status: 404 })
  const response = await net.fetch(pathToFileURL(file).href)
  return new Response(response.body, {
    headers: {
      'Content-Type': /\.png$/i.test(file) ? 'image/png' : 'image/jpeg',
      'Access-Control-Allow-Origin': APP_URL.origin,
    },
  })
}

/** Answers the page's questions about the photo folders (see preload.cjs). */
function answerPage() {
  const handle = (channel, answer) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (new URL(event.senderFrame.url).origin !== APP_URL.origin) throw new Error('Not allowed')
      return answer(event, ...args)
    })

  // The folder comes from the system's own chooser or from a drop, never from the page itself.
  handle('folders:add', async (event) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(
      BrowserWindow.fromWebContents(event.sender),
      { title: 'Add a photo folder', properties: ['openDirectory'] },
    )
    if (canceled || filePaths.length === 0) return false
    await photoFolders.add(filePaths[0])
    return true
  })
  handle('folders:add-dropped', async (_event, paths) => {
    let added = false
    for (const dropped of paths) {
      const info = dropped ? await stat(dropped).catch(() => null) : null // "" for a made-up file
      if (!info?.isDirectory()) continue
      await photoFolders.add(dropped)
      added = true
    }
    return added
  })
  handle('folders:remove', (_event, folder) => photoFolders.remove(String(folder)))
  handle('folders:scan', ({ sender }) =>
    photoFolders.scan((done, total) => {
      if (!sender.isDestroyed()) sender.send('folders:progress', done, total)
    }),
  )
}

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
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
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

  // The back and forward buttons of a mouse need nothing here: the page handles them itself, and
  // an 'app-command' listener would go back a second time.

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
  app.whenReady().then(async () => {
    await photoFolders.load()
    protocol.handle(PHOTO_SCHEME, servePhoto)
    answerPage()
    Menu.setApplicationMenu(createMenu())
    createWindow()
  })
}
