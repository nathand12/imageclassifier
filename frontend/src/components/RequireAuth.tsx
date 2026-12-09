import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { AuthState, SignedInAuth } from '../hooks/useAuth'
import { Binder } from './Binder'
import { BottomTabs } from './BottomTabs'
import { Dashboard } from './dashboard/Dashboard'
import { HeaderStrip } from './ui/HeaderStrip'
import { PlaceholderBlocks } from './ui/PlaceholderBlocks'

type Props = {
  auth: AuthState
  // Called only when signed in. A function (not plain children) so the page gets the
  // signed-in `auth` with its `user` and `logout`, already known to be there.
  render: (auth: SignedInAuth) => ReactNode
}

// Wraps every protected route: loading shows placeholders, signed out goes to /login
// (remembering the page asked for), signed in shows the page.
export function RequireAuth({ auth, render }: Props) {
  const location = useLocation()

  if (auth.status === 'loading') {
    return (
      <Binder
        coverColor={null}
        dashboard={<Dashboard user={null} />}
        sideTabs={null}
        bottomTabs={<BottomTabs disabled fieldNotesId={null} />}
      >
        <HeaderStrip title="One moment" />
        <PlaceholderBlocks />
      </Binder>
    )
  }
  if (auth.status === 'signedOut') {
    const from = `${location.pathname}${location.search}`
    return <Navigate to="/login" replace state={{ from }} />
  }
  return <>{render(auth)}</>
}
