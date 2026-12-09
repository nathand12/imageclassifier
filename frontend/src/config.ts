// The only place that reads Vite environment values. Everything else imports from here.

// `npm run dev:mock` runs Vite with --mode mock, so mode "mock" means the same as
// VITE_USE_MOCKS=true. That works on Windows and Linux without extra packages.
const useMocks = import.meta.env.VITE_USE_MOCKS === 'true' || import.meta.env.MODE === 'mock'

export const config = {
  // Empty means "same origin": the browser calls /api and Vite forwards it to the backend.
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, ''),
  useMocks,
}
