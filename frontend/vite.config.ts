import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Fixed port: the backend and the README expect 5273. strictPort fails loudly
    // instead of silently picking another port.
    port: 5273,
    strictPort: true,
    // Listen on all interfaces, not just IPv6 loopback (::1), so port forwarding from a
    // container (which connects via 127.0.0.1) reaches the server.
    host: true,
    // The browser only talks to /api on its own origin; Vite forwards it to the backend.
    proxy: {
      '/api': 'http://localhost:8180',
    },
    // File-change events do not cross a Windows folder mounted into a Linux container, so
    // Vite polls instead. Without it, an edit made on the Windows side is never noticed.
    watch: {
      usePolling: true,
      interval: 500,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Page-level tests in mock mode talk to the mock API, which is slower than unit tests.
    testTimeout: 15000,
  },
})
