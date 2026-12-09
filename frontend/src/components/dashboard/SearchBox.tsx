import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { SearchResults } from './SearchResults'
import styles from './SearchBox.module.css'

// The "Find a bird" input. Typing goes to Browse (/) and sets ?q= after a 250 ms pause.
// It shows the current q on Browse and is empty on every other page.
export function SearchBox() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const onBrowse = pathname === '/'
  const urlQ = onBrowse ? (params.get('q') ?? '') : ''

  const [text, setText] = useState(urlQ)
  const pause = useDebouncedValue(text, 250)

  // Follow the address when it changes by other means (back button, "Clear search",
  // leaving Browse). Done while rendering, which React allows for this "reset on change" case.
  const [seenUrlQ, setSeenUrlQ] = useState(urlQ)
  if (seenUrlQ !== urlQ) {
    setSeenUrlQ(urlQ)
    setText(urlQ)
  }

  // After a pause in typing, put the text in the address.
  useEffect(() => {
    if (pause === urlQ) return
    const next = new URLSearchParams(onBrowse ? params : undefined)
    if (pause) next.set('q', pause)
    else next.delete('q')
    const query = next.toString()
    navigate(`/${query ? `?${query}` : ''}`, { replace: onBrowse })
    // Only the typed text should trigger this, not the address changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pause])

  return (
    <div className={styles.search}>
      <label className={styles.field}>
        <span className={styles.label}>Find a bird</span>
        <input
          className={styles.input}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoComplete="off"
        />
      </label>
      {urlQ && <SearchResults q={urlQ} />}
    </div>
  )
}
