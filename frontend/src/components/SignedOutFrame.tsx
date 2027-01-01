import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { AuthState, SignedOutAuth } from '../hooks/useAuth'
import { Binder } from './Binder'
import { TopTabs } from './TopTabs'
import { Dashboard } from './dashboard/Dashboard'
import { HeaderStrip } from './ui/HeaderStrip'
import { PlaceholderBlocks } from './ui/PlaceholderBlocks'

type Props = {
  auth: AuthState
  render: (auth: SignedOutAuth) => ReactNode // the sign-in or sign-up page
}

// The binder around /login and /register: no side tabs, disabled top tabs.
// Someone who is already signed in is sent on to the page they asked for (or Browse).
export function SignedOutFrame({ auth, render }: Props) {
  const location = useLocation()

  if (auth.status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from ?? '/'} replace />
  }

  return (
    <Binder dashboard={<Dashboard user={null} />} sideTabs={null} topTabs={<TopTabs disabled />}>
      {auth.status === 'loading' ? (
        <>
          <HeaderStrip title="One moment" />
          <PlaceholderBlocks />
        </>
      ) : (
        render(auth)
      )}
    </Binder>
  )
}
