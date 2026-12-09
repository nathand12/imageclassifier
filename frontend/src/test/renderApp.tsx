// Helpers for page-level tests: render the whole app at an address, in mock mode.
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from '../App'
import { TEST_USER, state } from '../mocks/state'

// Pretends the test user already has a session (like after a reload while signed in).
export function signInTestUser(): void {
  state.sessionUserId = TEST_USER.id
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}
