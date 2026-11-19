import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Listen on all interfaces, not just IPv6 loopback (::1). Inside the devcontainer,
    // VS Code's port forwarding connects via 127.0.0.1, so a ::1-only server never answers.
    host: true,
  },
})
