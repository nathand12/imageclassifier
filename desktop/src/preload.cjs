// What the page may ask of the desktop app: the photo folders and the window's
// own buttons, and nothing else.
const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('birdDesktop', {
  addFolder: () => ipcRenderer.invoke('folders:add'),
  // The files of a drop; only those that are folders are added.
  addDropped: (files) => ipcRenderer.invoke('folders:add-dropped', files.map(webUtils.getPathForFile)),
  removeFolder: (folder) => ipcRenderer.invoke('folders:remove', folder),
  scan: () => ipcRenderer.invoke('folders:scan'),
  onProgress: (listener) => {
    const handler = (_event, done, total) => listener(done, total)
    ipcRenderer.on('folders:progress', handler)
    return () => ipcRenderer.off('folders:progress', handler)
  },
})

contextBridge.exposeInMainWorld('birdWindow', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  // Filled: maximized or full screen.
  isFilled: () => ipcRenderer.invoke('window:is-filled'),
  onFilled: (listener) => {
    const handler = (_event, filled) => listener(filled)
    ipcRenderer.on('window:filled', handler)
    return () => ipcRenderer.off('window:filled', handler)
  },
})
