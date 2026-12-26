// Everything a signed-in user sees: the binder frame and one page per route.
// The state shared between pages lives here and is passed down as props.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Route, Routes, useLocation, useMatch } from 'react-router'
import { Binder } from './components/Binder'
import { BottomTabs } from './components/BottomTabs'
import { SideTabs } from './components/SideTabs'
import { Dashboard } from './components/dashboard/Dashboard'
import { BirdPage } from './components/bird-page/BirdPage'
import { Identify } from './components/photo-pages/Identify'
import { MyPhotos } from './components/photo-pages/MyPhotos'
import { PhotoNotes } from './components/photo-pages/PhotoNotes'
import { Browse } from './components/pages/Browse'
import { HowToUse } from './components/pages/HowToUse'
import { MySightings } from './components/pages/MySightings'
import { NotFound } from './components/pages/NotFound'
import type { SignedInAuth } from './hooks/useAuth'
import { useBirdTotal } from './hooks/useBirdTotal'
import { useFocusHeading } from './hooks/useFocusHeading'
import { useRecentBirds } from './hooks/useRecentBirds'
import { useSingleUpload } from './hooks/useSingleUpload'
import { useSightings } from './hooks/useSightings'
import { useUploadQueue } from './hooks/useUploadQueue'
import { countUploads } from './lib/uploadQueue'
import type { BirdTheme } from './types/view'

type Props = { auth: SignedInAuth }

export function SignedInApp({ auth }: Props) {
  const { pathname } = useLocation()
  const openId = useMatch('/birds/:id')?.params.id ?? null

  const sightings = useSightings()
  const { recent, remember } = useRecentBirds()
  const totalBirds = useBirdTotal()
  // Both live here so an upload survives changing pages.
  const single = useSingleUpload()
  const uploads = useUploadQueue()
  const counts = useMemo(() => countUploads(uploads.items), [uploads.items])
  const unfinished = counts.waiting + counts.uploading + (single.busy ? 1 : 0)

  // A bird the model is sure about joins the sightings during the upload: load them again.
  const reloadSightings = sightings.reload
  const singleDone = single.photo?.id
  useEffect(() => {
    if (counts.identified > 0 || singleDone) void reloadSightings()
  }, [counts.identified, singleDone, reloadSightings])

  // The theme a page announced with onTheme. It is dropped as soon as the route changes,
  // so the cover and tabs are neutral until the new page has loaded and announced its own.
  const [themeState, setThemeState] = useState<{ path: string; theme: BirdTheme | null }>({
    path: pathname,
    theme: null,
  })
  if (themeState.path !== pathname) setThemeState({ path: pathname, theme: null })
  const theme = themeState.path === pathname ? themeState.theme : null
  const onTheme = useCallback(
    (next: BirdTheme | null) => setThemeState((s) => ({ path: s.path, theme: next })),
    [],
  )

  useFocusHeading()

  return (
    <Binder
      coverColor={theme?.deep ?? null}
      dashboard={
        <Dashboard
          user={auth.user}
          sightings={sightings.sightings}
          totalBirds={totalBirds}
          unfinishedUploads={unfinished}
          onLogout={auth.logout}
        />
      }
      sideTabs={
        <SideTabs recent={recent} openId={openId} openPop={openId ? (theme?.pop ?? null) : null} />
      }
      bottomTabs={<BottomTabs disabled={false} fieldNotesId={recent[0]?.id ?? null} />}
    >
      <Routes>
        <Route path="/" element={<Browse sightings={sightings.sightings} />} />
        <Route
          path="/birds/:id"
          element={
            <BirdPage
              sightings={sightings.sightings}
              onAddSighting={(id) => void sightings.add(id)}
              onRemoveSighting={(id) => void sightings.remove(id)}
              sightingError={sightings.error}
              onRemember={remember}
              onTheme={onTheme}
            />
          }
        />
        <Route
          path="/sightings"
          element={<MySightings sightings={sightings.sightings} loaded={sightings.loaded} />}
        />
        <Route path="/about" element={<HowToUse />} />
        <Route path="/identify" element={<Identify single={single} uploads={uploads} />} />
        <Route path="/photos" element={<MyPhotos />} />
        <Route
          path="/photos/:id"
          element={
            <PhotoNotes
              sightings={sightings.sightings}
              onSightingsChanged={() => void sightings.reload()}
              onTheme={onTheme}
            />
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Binder>
  )
}
