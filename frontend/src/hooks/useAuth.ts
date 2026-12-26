// Who is signed in. Lives once, in App.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchMe, loginUser, logoutUser, registerUser } from '../api/auth'
import { ApiError, isAbortError, setUnauthorizedHandler } from '../api/http'
import { clearRecent } from '../lib/storage'
import type { User } from '../types/api'

export type SignedOutAuth = {
  status: 'signedOut'
  // Both reject with an ApiError whose `detail` is a sentence for the user.
  login: (email: string, password: string) => Promise<void>
  // Registers, then signs in (the API does not sign in by itself).
  register: (username: string, email: string, password: string) => Promise<void>
}
export type SignedInAuth = {
  status: 'signedIn'
  user: User
  // Rejects when the server did not end the session: the user is then still signed in.
  logout: () => Promise<void>
}
export type AuthState = { status: 'loading' } | SignedOutAuth | SignedInAuth

type Session = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: User }

export function useAuth(): AuthState {
  const [session, setSession] = useState<Session>({ status: 'loading' })

  // On page load, ask the backend who we are: 200 = signed in, 401 = signed out.
  useEffect(() => {
    const controller = new AbortController()
    fetchMe(controller.signal)
      .then((user) => setSession({ status: 'signedIn', user }))
      .catch((error) => {
        if (!isAbortError(error)) setSession({ status: 'signedOut' })
      })
    return () => controller.abort()
  }, [])

  // Any later 401 means the session ended: switch to signed out.
  useEffect(() => {
    setUnauthorizedHandler(() => setSession({ status: 'signedOut' }))
    return () => setUnauthorizedHandler(null)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const user = await loginUser({ email, password })
    setSession({ status: 'signedIn', user })
  }, [])

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      await registerUser({ username, email, password })
      await login(email, password)
    },
    [login],
  )

  const logout = useCallback(async () => {
    try {
      await logoutUser()
    } catch (error) {
      // 401: the session was already over, which is what was asked for. After any other error
      // the session still works, so showing "signed out" would leave the account open.
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    clearRecent() // logging out clears the recent birds
    setSession({ status: 'signedOut' })
  }, [])

  return useMemo<AuthState>(() => {
    if (session.status === 'loading') return { status: 'loading' }
    if (session.status === 'signedOut') return { status: 'signedOut', login, register }
    return { status: 'signedIn', user: session.user, logout }
  }, [session, login, register, logout])
}
