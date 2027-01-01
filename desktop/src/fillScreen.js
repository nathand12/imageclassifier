// Makes a window fill the screen and brings it back to the size it had.

/**
 * Windows cannot really maximize a see-through window. Electron imitates it and then guesses from the
 * window's size whether it is maximized. With a scaled display that guess can be wrong, and the window
 * never gets smaller again. So on Windows the app gives it the size itself and remembers the old one.
 *
 * @param {import('electron').BrowserWindow} window
 * @param {{ imitate: boolean, workArea: () => import('electron').Rectangle, onChange: (filled: boolean) => void }} options
 *   workArea: the screen the window is on, without the taskbar
 */
export function createFillScreen(window, { imitate, workArea, onChange }) {
  let before = null // where the window was; only while it is imitated

  const isFilled = () => before !== null || window.isMaximized() || window.isFullScreen()

  function toggle() {
    if (window.isFullScreen()) {
      window.setFullScreen(false)
    } else if (before) {
      const bounds = before
      before = null
      window.setBounds(bounds)
      onChange(false)
    } else if (window.isMaximized()) {
      window.unmaximize()
    } else if (imitate) {
      before = window.getBounds()
      window.setBounds(workArea())
      onChange(true)
    } else {
      window.maximize()
    }
  }

  for (const change of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    window.on(change, () => onChange(isFilled()))
  }
  return { isFilled, toggle }
}
