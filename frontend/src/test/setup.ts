// Runs before every test file: jest-dom matchers, the mock API server, clean state.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { File as NodeFile } from 'node:buffer'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from '../mocks/server'
import { resetMockState } from '../mocks/state'

// Two test-only fixes around Node's fetch:
//  1. It needs absolute addresses; the app calls "/api/...". Make them absolute.
//  2. It does not understand jsdom's FormData and File (the file name would be lost, so the
//     mock API could not see "multi" or "fail" in it). Rebuild the form with Node's own classes.
async function toNodeForm(form: FormData): Promise<FormData> {
  const probe = await new Response('a=b', {
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  }).formData()
  const nodeForm = new (probe.constructor as new () => FormData)()
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') {
      nodeForm.append(key, value)
    } else {
      const bytes = await value.arrayBuffer()
      nodeForm.append(
        key,
        new NodeFile([new Uint8Array(bytes)], value.name, { type: value.type }) as unknown as Blob,
      )
    }
  }
  return nodeForm
}

// Must run AFTER server.listen(): the mock server wraps fetch, and our fix has to sit in front of it.
function installFetchFixes() {
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/')) {
      input = `${window.location.origin}${input}`
    }
    if (init?.body instanceof FormData) init = { ...init, body: await toNodeForm(init.body) }
    return realFetch(input, init)
  }) as typeof fetch
}

// jsdom has the <dialog> element but not the two methods that open and close it.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  installFetchFixes()
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetMockState()
  window.localStorage.clear()
})
afterAll(() => server.close())
