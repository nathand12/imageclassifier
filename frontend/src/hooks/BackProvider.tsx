import { useCallback, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { BackContext, type Back } from './useBack'

type Entry = { key: string; path: string; title: string }
type Trail = { entries: Entry[]; at: number } // `at`: the entry that is on screen

// A page that belongs to a list leads there when the app was opened on it.
function parentOf(path: string): { path: string; title: string } | null {
  if (path.startsWith('/birds/')) return { path: '/', title: 'Browse' }
  if (path.startsWith('/photos/') || path === '/review') {
    return { path: '/photos', title: 'My photos' }
  }
  return null
}

// Follows the browser's history, which cannot be read, so that a page can offer "Back to My
// photos". Going back skips the entries of the page itself: a filter or a page number is an
// entry too.
export function BackProvider({ children }: { children: ReactNode }) {
  const { key, pathname } = useLocation()
  const type = useNavigationType()
  const navigate = useNavigate()
  const [trail, setTrail] = useState<Trail>({
    entries: [{ key, path: pathname, title: '' }],
    at: 0,
  })

  // A new address (allowed during render, React re-runs it at once).
  const isHere = (each: Entry) => each.key === key && each.path === pathname
  if (!isHere(trail.entries[trail.at])) {
    const { entries, at } = trail
    const known = entries.findIndex(isHere)
    // The same page with another filter keeps its name; any other page says its own.
    const title = entries[at].path === pathname ? entries[at].title : ''
    const entry = { key, path: pathname, title }
    if (known >= 0) setTrail({ entries, at: known })
    else if (type === 'PUSH')
      setTrail({ entries: [...entries.slice(0, at + 1), entry], at: at + 1 })
    else if (type === 'REPLACE') setTrail({ entries: [...entries.slice(0, at), entry], at })
    else setTrail({ entries: [entry], at: 0 })
  }

  const setTitle = useCallback(
    (title: string) =>
      setTrail((old) =>
        old.entries[old.at].title === title
          ? old
          : { ...old, entries: old.entries.map((e, i) => (i === old.at ? { ...e, title } : e)) },
      ),
    [],
  )

  const { entries, at } = trail
  const here = entries[at].path
  const from = entries.findLastIndex((e, i) => i < at && e.path !== here && e.title !== '')
  const parent = parentOf(here)
  let back: Back['back'] = null
  if (from >= 0) back = { title: entries[from].title, go: () => void navigate(from - at) }
  else if (parent) back = { title: parent.title, go: () => void navigate(parent.path) }

  return <BackContext value={{ back, setTitle }}>{children}</BackContext>
}
