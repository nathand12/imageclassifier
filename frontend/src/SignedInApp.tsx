// Everything a signed-in user sees: the binder frame and one page per route.
// The state shared between pages lives here and is passed down as props.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Route, Routes, useLocation, useMatch } from 'react-router'
import { Binder } from './components/Binder'
import { TopTabs } from './components/TopTabs'
import { SideTabs } from './components/SideTabs'
import { Dashboard } from './components/dashboard/Dashboard'
import { BirdPage } from './components/bird-page/BirdPage'
import { Identify } from './components/photo-pages/Identify'
import { MyPhotos } from './components/photo-pages/MyPhotos'
import { PhotoGroups } from './components/photo-pages/PhotoGroups'
import { PhotoNotes } from './components/photo-pages/PhotoNotes'
import { Review } from './components/review/Review'
import { Spotted } from './components/spotted/Spotted'
import { Browse } from './components/pages/Browse'
import { HowToUse } from './components/pages/HowToUse'
import { MySightings } from './components/pages/MySightings'
import { NotFound } from './components/pages/NotFound'
import { Settings } from './components/pages/Settings'
import type { SignedInAuth } from './hooks/useAuth'
import { BackProvider } from './hooks/BackProvider'
import { useBirdTotal } from './hooks/useBirdTotal'
import { useHomeArea } from './hooks/useHomeArea'
import { useFocusHeading } from './hooks/useFocusHeading'
import { usePhotoFolders } from './hooks/usePhotoFolders'
import { useRecentBirds } from './hooks/useRecentBirds'
import type { ReviewHistory } from './hooks/useReview'
import { useReviewCounts } from './hooks/useReviewCounts'
import { useSingleUpload } from './hooks/useSingleUpload'
import { useSightings } from './hooks/useSightings'
import { useUploadQueue } from './hooks/useUploadQueue'
import { usePreferences } from './lib/preferences'
import { countUploads } from './lib/uploadQueue'
import type { BirdTheme } from './types/view'

type Props = { auth: SignedInAuth }

export function SignedInApp({ auth }: Props) {
  return (
    <BackProvider>
      <Pages auth={auth} />
    </BackProvider>
  )
}

function Pages({ auth }: Props) {
  const { pathname } = useLocation()
  const openId = useMatch('/birds/:id')?.params.id ?? null

  const sightings = useSightings()
  const { recent, remember, clear } = useRecentBirds()
  const { birdColors, home } = usePreferences()
  useHomeArea(home)
  const totalBirds = useBirdTotal()
  // Both live here so an upload survives changing pages.
  const single = useSingleUpload()
  const uploads = useUploadQueue()
  const counts = useMemo(() => countUploads(uploads.items), [uploads.items])
  // The number of finished photos, but only between batches.
  const [settled, setSettled] = useState(0)
  if (!uploads.running && !single.busy && settled !== counts.settled) setSettled(counts.settled)
  const folders = usePhotoFolders(`${settled} ${pathname === '/identify'}`)
  const unfinished = counts.waiting + counts.uploading + (single.busy ? 1 : 0)

  // A bird the model is sure about joins the sightings during the upload: load them again.
  const reloadSightings = sightings.reload
  const singleDone = single.photo?.id
  useEffect(() => {
    if (counts.identified > 0 || singleDone) void reloadSightings()
  }, [counts.identified, singleDone, reloadSightings])

  // The number on the REVIEW tab: new after an upload, an answer and on every page.
  const [answers, setAnswers] = useState(0)
  const onReviewed = useCallback(() => {
    setAnswers((n) => n + 1)
    void reloadSightings()
  }, [reloadSightings])
  const reviewCounts = useReviewCounts(`${settled} ${singleDone} ${answers} ${pathname}`)

  const [reviewHistory] = useState<ReviewHistory>(() => new Map())

  const toName = reviewCounts
    ? reviewCounts.to_review + reviewCounts.wrong_guess + reviewCounts.not_sure
    : 0

  // The theme a page announced with onTheme. It is dropped as soon as the route changes,
  // so the open side tab is neutral until the new page has loaded and announced its own.
  const [themeState, setThemeState] = useState<{ path: string; theme: BirdTheme | null }>({
    path: pathname,
    theme: null,
  })
  if (themeState.path !== pathname) setThemeState({ path: pathname, theme: null })
  const theme = birdColors && themeState.path === pathname ? themeState.theme : null
  const onTheme = useCallback(
    (next: BirdTheme | null) => setThemeState((s) => ({ path: s.path, theme: next })),
    [],
  )

  useFocusHeading()

  return (
    <Binder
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
        recent.length > 0 ? (
          <SideTabs
            recent={recent}
            openId={openId}
            openPop={openId ? (theme?.pop ?? null) : null}
            onClear={clear}
          />
        ) : null
      }
      topTabs={<TopTabs disabled={false} waiting={toName} />}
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
          path="/spotted"
          element={<Spotted sightings={sightings.sightings} loaded={sightings.loaded} />}
        />
        <Route
          path="/sightings"
          element={
            <MySightings
              sightings={sightings.sightings}
              loaded={sightings.loaded}
              total={totalBirds}
            />
          }
        />
        <Route
          path="/settings"
          element={
            <Settings
              user={auth.user}
              recentCount={recent.length}
              onClearRecent={clear}
              unfinishedUploads={unfinished}
              onLogout={auth.logout}
            />
          }
        />
        <Route path="/about" element={<HowToUse />} />
        <Route
          path="/identify"
          element={<Identify single={single} uploads={uploads} folders={folders} />}
        />
        <Route path="/photos" element={<MyPhotos onSightingsChanged={onReviewed} />} />
        <Route path="/photos/groups" element={<PhotoGroups onSightingsChanged={onReviewed} />} />
        <Route
          path="/review"
          element={
            <Review counts={reviewCounts} history={reviewHistory} onSightingsChanged={onReviewed} />
          }
        />
        <Route
          path="/photos/:id"
          element={
            <PhotoNotes
              sightings={sightings.sightings}
              onSightingsChanged={onReviewed}
              onTheme={onTheme}
            />
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Binder>
  )
}
