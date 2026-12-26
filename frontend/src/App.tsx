// The top of the app: who is signed in, and which route shows what.
//   /login, /register   open to everyone (inside the binder, no tabs)
//   everything else     needs a login: RequireAuth sends a signed-out user to /login

import { Route, Routes } from 'react-router'
import { RequireAuth } from './components/RequireAuth'
import { SignedOutFrame } from './components/SignedOutFrame'
import { Login } from './components/pages/Login'
import { Register } from './components/pages/Register'
import { useAppearance } from './hooks/useAppearance'
import { useAuth } from './hooks/useAuth'
import { SignedInApp } from './SignedInApp'

export function App() {
  const auth = useAuth()
  useAppearance()

  return (
    <Routes>
      <Route
        path="/login"
        element={<SignedOutFrame auth={auth} render={(a) => <Login auth={a} />} />}
      />
      <Route
        path="/register"
        element={<SignedOutFrame auth={auth} render={(a) => <Register auth={a} />} />}
      />
      <Route
        path="*"
        element={<RequireAuth auth={auth} render={(a) => <SignedInApp auth={a} />} />}
      />
    </Routes>
  )
}
