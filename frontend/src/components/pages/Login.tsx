import { useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage } from '../../api/http'
import type { SignedOutAuth } from '../../hooks/useAuth'
import { BadgeButton } from '../ui/BadgeButton'
import { HeaderStrip } from '../ui/HeaderStrip'
import { MessagePill } from '../ui/MessagePill'
import { StickerCard } from '../ui/StickerCard'
import { TextLink } from '../ui/TextLink'
import { AuthField } from './AuthField'
import styles from './AuthForm.module.css'

type Props = { auth: SignedOutAuth }

// /login. On success the frame sends the user to the page they asked for.
export function Login({ auth }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await auth.login(email, password)
    } catch (e) {
      setError(errorMessage(e, 'Something went wrong. Try again.'))
      setBusy(false)
    }
  }

  return (
    <>
      <HeaderStrip title="Sign in" />
      <div className={styles.center}>
        <div className={styles.card}>
          <StickerCard tilt={-1} frame="cool" label="field guide pass">
            <form className={styles.form} onSubmit={submit}>
              <AuthField
                label="Email"
                type="email"
                value={email}
                onChange={setEmail}
                autoComplete="email"
              />
              <AuthField
                label="Password"
                type="password"
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
              />
              {error && <MessagePill>{error}</MessagePill>}
              <div className={styles.actions}>
                <BadgeButton type="submit" color="slate" busy={busy}>
                  {busy ? 'One moment…' : 'OPEN THE GUIDE.'}
                </BadgeButton>
                <TextLink to="/register">New here? Create an account</TextLink>
              </div>
            </form>
          </StickerCard>
        </div>
      </div>
    </>
  )
}
