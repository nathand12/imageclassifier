import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { AuthState, SignedOutAuth } from '../hooks/useAuth'
import { Binder } from './Binder'
import { BottomTabs } from './BottomTabs'
import { Dashboard } from './dashboard/Dashboard'
import { HeaderStrip } from './ui/HeaderStrip'
import { PlaceholderBlocks } from './ui/PlaceholderBlocks'

type Props = {
  auth: AuthState
  render: (auth: SignedOutAuth) => ReactNode // the sign-in or sign-up page
}

// The binder around /login and /register: neutral cover, no side tabs, disabled bottom tabs.
// Someone who is already signed in is sent on to the page they asked for (or Browse).
export function SignedOutFrame({ auth, render }: Props) {
  const location = useLocation()

  if (auth.status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from ?? '/'} replace />
  }

  return (
    <Binder
      coverColor={null}
      dashboard={<Dashboard user={null} />}
      sideTabs={null}
      bottomTabs={<BottomTabs disabled fieldNotesId={null} />}
    >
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
