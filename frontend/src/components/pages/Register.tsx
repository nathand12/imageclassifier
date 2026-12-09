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

// /register. Registers, then signs in; the frame then leaves this page.
export function Register({ auth }: Props) {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await auth.register(username, email, password)
    } catch (e) {
      setError(errorMessage(e, 'Something went wrong. Try again.'))
      setBusy(false)
    }
  }

  return (
    <>
      <HeaderStrip title="New field guide" />
      <div className={styles.center}>
        <div className={styles.card}>
          <StickerCard tilt={-1} frame="cool" label="field guide pass">
            <form className={styles.form} onSubmit={submit}>
              <AuthField
                label="Username"
                value={username}
                onChange={setUsername}
                autoComplete="username"
              />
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
                autoComplete="new-password"
              />
              {error && <MessagePill>{error}</MessagePill>}
              <div className={styles.actions}>
                <BadgeButton type="submit" color="slate" busy={busy}>
                  {busy ? 'One moment…' : 'START MY GUIDE.'}
                </BadgeButton>
                <TextLink to="/login">Already have a pass? Sign in</TextLink>
              </div>
            </form>
          </StickerCard>
        </div>
      </div>
    </>
  )
}
