import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { config } from './config'
import { getDesktopWindow } from './lib/desktop'
import './styles/global.css'

// In mock mode the mock API (a service worker) must be running before the first request.
async function start() {
  if (config.useMocks) {
    const { worker } = await import('./mocks/browser')
    await worker.start({ onUnhandledFrame: 'bypass' })
  }

  if (getDesktopWindow()) document.documentElement.dataset.window = 'clear' // see global.css

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

void start()
