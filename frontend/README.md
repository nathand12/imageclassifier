# Frontend

React + TypeScript (strict) + Vite. Plain CSS (CSS Modules plus `src/styles/global.css`). The contract with
the backend is `../docs/API.md`.

## Start

```bash
npm install
npm run dev            # real backend: http://localhost:5273, /api is forwarded to http://localhost:8180
npm run dev:mock       # mock API in the browser: nothing else needs to run
```

| Port | What                                                                   |
| ---- | ---------------------------------------------------------------------- |
| 5273 | This frontend (Vite; fixed, it fails instead of choosing another port) |
| 8180 | Backend (Spring Boot); Vite forwards `/api` there                      |
| 8100 | Model service (called only by the backend)                             |

Other scripts: `npm run build`, `npm run lint`, `npm test` (Vitest, once), `npm run format` (Prettier).

Settings are read once in `src/config.ts`: `VITE_API_BASE_URL` (empty = same origin) and `VITE_USE_MOCKS`
(copy `.env.example` to `.env.local`). `npm run dev:mock` runs Vite with `--mode mock`, which counts as
`VITE_USE_MOCKS=true`, so it works on Windows and Linux without extra packages.

## Mock mode and the test login

In mock mode a service worker (MSW, `public/mockServiceWorker.js`) answers every endpoint of `API.md` from memory.
Mock mode starts **signed out**. Sign in with:

- email `tester@example.com`
- password `correct-horse-battery`

or register a new account (it starts empty). The mock follows the real rules: CSRF header, `401` without a login,
fixed error sentences, paging with `next_cursor`. Seed data: ~29 birds (the real robin record unchanged, 23 other real
records, five hand-made `test_*` birds marked "(test data)"), four photos (one bird, three birds with one
`needs_review`, no bird, one `FAILED`) and a few sightings. Uploading a file whose name contains `multi`, `empty` or
`fail` gives three birds, none, or a failed photo; anything else gives one robin. `/file` and `/thumb` return a
generated SVG saying "test photo". Everything resets when the page reloads.

Code: `src/mocks/` (`handlers/` one file per area, `state.ts` the in-memory data, `seed.ts`, `fixtures/`, `browser.ts`
for the worker, `server.ts` for tests).

## Folder upload

On `/identify`, choosing one photo works as before (preview, "IDENTIFY IT.", then its Photo notes page). Choosing
several photos, "Choose a folder", or dropping a folder on the picture box starts a **folder upload**: folders inside
the folder are included, files that are not JPEG or PNG or are over 20 MB are skipped and counted, and each photo is
identified by itself.

It runs **in the browser**. There is no batch endpoint: every photo goes to the same `POST /api/photos` as a single
upload, two at a time (`UPLOAD_CONCURRENCY` in `src/hooks/useUploadQueue.ts`; the model sits on one GPU, so more does
not help). `SignedInApp` owns the queue, so it keeps running while you open other pages; closing or reloading the tab
ends it (the browser asks first while photos are uploading). Photos already uploaded stay; the rest can be chosen again.

- `hooks/useUploadQueue.ts`: the queue (waiting, uploading, done or failed; Stop, Resume, Retry, Clear).
- `lib/uploadQueue.ts`: the pure parts (counting, the order of the rows, the wording).
- `components/photo-pages/collectPhotoFiles.ts`: walks a dropped folder and filters the files.
- `components/photo-pages/BatchUploadCard.tsx`, `BatchRow.tsx`: the progress line, the bar and one row per photo.

A photo the model could not answer for counts as uploaded ("Model didn't answer"); try it again from its Photo notes
page. "failed" means the upload itself failed, and has a Retry.

## Folder map

```
src/
  main.tsx, App.tsx       start-up; App = auth + routes. SignedInApp.tsx = the frame and a page per route
  config.ts               the only place that reads env values
  types/api.ts            raw API shapes        types/view.ts   what components receive
  api/                    http.ts (fetch wrapper), auth, birds, photos, sightings: one function per endpoint
  lib/                    pure functions with tests: colors, habitats, photoLicense, format, storage,
                          toBirdView, toPhotoView, toSightings, pickTabs
  hooks/                  useAuth, useSightings, useRecentBirds, useBirdSearch, useBirdTotal, ...
  components/
    ui/                   shared building blocks (see ui/README.md)
    Binder, SideTabs, BottomTabs, RequireAuth, SignedOutFrame
    dashboard/            the left page
    pages/                Browse, MySightings, HowToUse, NotFound, Login, Register
    bird-page/            BirdPage and its cards      photo-pages/   Identify, PhotoNotes, MyPhotos
  mocks/, test/, styles/global.css
```

## How data flows

`api` (fetch, raw JSON) -> `lib` (`toBirdView`, `toPhotoView`, `toSightings`: raw -> display types) -> hooks
(state, loading, errors) -> components (only display types, never raw API shapes). Only `src/api` and `src/lib`
know the raw shape. `http.ts` adds cookies and the CSRF header, turns errors into `ApiError` (with the backend's
sentence in `detail`), and tells `useAuth` about every `401`.

## How bird colors reach the page

1. `lib/colors.ts` `getBirdTheme(colors)` turns color names into `{ deep, pop, soft, soft2 }`.
2. A bird page (`BirdPage`, `PhotoNotes`) sets four CSS variables on its root with `themeStyle(theme)`
   (`--bird-deep`, `--bird-pop`, `--bird-soft`, `--bird-soft2`) and the class `bird-theme` (300 ms fade).
   Cards only use the variables. `global.css` defines neutral values on `:root`, so everything else stays neutral.
3. The pages also call `onTheme(theme)`. `SignedInApp` gives `theme.deep` to the binder cover and `theme.pop` to the
   open side tab. The theme is dropped on every route change, so the frame is neutral until the new page announces its own.

## Tests

`npm test` runs unit tests for `lib`, the API layer, the mock API, hooks, the building blocks, the side tabs, the
account pages and every route in mock mode (signed out shows sign-in; signed in shows the frame and the page).
Tests start the mock API with `src/test/setup.ts` and reset it after each test. Sign in inside a test with
`signInTestUser()` from `src/test/renderApp.tsx`.

## Changing the photo license allowlist

Edit `ALLOWED_LICENSES` in `src/lib/photoLicense.ts` (nothing else). Habitat photo files and credits live in
`src/lib/habitats.ts` (files in `public/habitats/`).
