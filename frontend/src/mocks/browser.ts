// The mock API for the browser (a service worker). Started in main.tsx in mock mode only.
import { setupWorker } from 'msw/browser'
import { handlers } from './handlers'

export const worker = setupWorker(...handlers)
