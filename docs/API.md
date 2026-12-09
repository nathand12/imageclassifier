# API contract

The frontend, backend and model service talk to each other only through the endpoints below.

```
Browser (React, :5273) --/api/...--> Backend (Spring Boot, :8180) --/classify--> Model service (FastAPI, :8100)
                                           |
                                           +--> Postgres (:5433) and the uploads folder
```

- The browser only calls the backend, always under `/api`. In development Vite forwards `/api` to port 8180.
- Only the backend calls the model service.
- Both sides are built against the shapes in this file.

## 1. Rules for every backend endpoint

### 1.1 JSON

- Field names are `snake_case`.
- Times are ISO 8601 in UTC with a `Z`, for example `"2027-01-20T18:04:11Z"`. The one exception is `taken_at` (section 4.1).
- A field that has no value is present and `null`. It is never left out.
- A species id is the model's label in lower case: label `Turdus_migratorius`, id `turdus_migratorius`.

### 1.2 Login session

- The backend remembers the login with a session cookie, `JSESSIONID` (HttpOnly, SameSite=Lax). There is no token.
- Every `/api/**` endpoint needs a session, except `POST /api/auth/register`, `POST /api/auth/login` and `GET /api/auth/csrf`.
- Without a session the answer is `401` with the JSON error body below. Never a redirect, never HTML.
- Every query is filtered by the session's user. Something that belongs to another user answers `404`, the same as something that does not exist.

### 1.3 CSRF

- The backend sets a cookie named `XSRF-TOKEN` that JavaScript can read (not HttpOnly). Any `GET` under `/api` (including `GET /api/auth/csrf` and one that answers `401`) sets it when the browser does not have one yet. Login and logout answer with a new one.
- Every `POST`, `PATCH` and `DELETE` (including register, login and logout) must send that value back in the header `X-XSRF-TOKEN`.
- A missing or wrong token answers `403` with the JSON error body.
- The token changes after login and logout. The client reads the cookie again before every request and never stores the value.

### 1.4 Errors

Every backend error is Spring's `ProblemDetail` (`Content-Type: application/problem+json`):

```jsonc
{
  "title": "Bad Request",
  "status": 400,
  "detail": "Some fields are not valid.",     // one sentence, safe to show to the user
  "instance": "/api/auth/register",
  "fields": [                                  // only on validation errors (400)
    { "field": "password", "message": "must be at least 12 characters" }
  ]
}
```

Spring leaves out `type` when it is the default (`about:blank`), so clients must not expect it. The frontend shows `detail`. These sentences are fixed:

| Status | When | `detail` |
| --- | --- | --- |
| 400 | A body or parameter is not valid | `Some fields are not valid.` (with `fields`) |
| 400 | Upload without a `file` part, or an unknown `show`, `action` or `cursor` | A sentence naming the problem |
| 401 | No session | `You need to sign in.` |
| 401 | Wrong email or password | `Email or password is wrong.` |
| 403 | CSRF token missing or wrong | `Your session expired. Reload the page and try again.` |
| 404 | Photo not found, or not yours | `We couldn't find that photo.` |
| 404 | Detection not found, or not yours | `We couldn't find that bird on your photo.` |
| 404 | Bird id unknown | `We couldn't find that bird.` |
| 409 | Email already registered | `That email is already in use.` |
| 409 | Username already registered | `That username is already taken.` |
| 409 | Classify again on a photo that is not `FAILED` | `This photo has already been identified.` |
| 409 | Remove a sighting when there is none made with + | `There is no sighting to remove.` |
| 413 | Upload larger than 20 MB | `That file is larger than 20 MB.` |
| 415 | Upload that is not a JPEG or PNG | `Only JPEG and PNG photos can be identified.` |
| 500 | Anything unexpected | `Something went wrong on our side.` |

## 2. Shared shapes

```jsonc
// User
{ "id": 1, "username": "birder", "email": "birder@example.com" }

// Colors: color NAMES from the species data, not hex codes. Both lists may be empty.
{ "primary": ["brown", "red"], "accent": ["gray", "black"] }

// Box: pixels of the photo, origin top left. x1 < x2 and y1 < y2.
{ "x1": 1210, "y1": 640, "x2": 2105, "y2": 1730 }
```

**Lists that page** (`/api/birds`, `/api/photos`) all answer the same way:

```jsonc
{ "items": [ /* ... */ ], "total": 854, "next_cursor": "24" }   // next_cursor is null on the last page
```

- `limit` is optional, default 24, from 1 to 100. A value outside that range answers `400`.
- `cursor` is opaque to the client: send back exactly what `next_cursor` gave you, or leave it out for the first page. (The backend uses the row offset as text. Clients must not rely on that.)
- `total` counts every row that matches the filters, not just this page.

## 3. Auth

| Request | Body | Success | Failure |
| --- | --- | --- | --- |
| `GET /api/auth/csrf` | none | `200` `{ "token": "…", "header_name": "X-XSRF-TOKEN" }`, and sets the `XSRF-TOKEN` cookie | |
| `POST /api/auth/register` | `{ "username", "email", "password" }` | `201` with a `User` | `400` invalid, `409` taken |
| `POST /api/auth/login` | `{ "email", "password" }` | `200` with a `User`, and starts the session | `401`, same sentence for every wrong combination |
| `GET /api/auth/me` | none | `200` with a `User` | `401` |
| `POST /api/auth/logout` | none | `204`, session ended | |

- Validation: `username` 3 to 50 characters; `email` a valid address; `password` 12 to 128 characters. Email is compared without regard to case.
- **Register does not sign the user in.** The frontend calls login right after a successful register.

## 4. Photos

### 4.1 Shapes

```jsonc
// Photo
{
  "id": 42,
  "original_name": "IMG_0193.jpg",
  "uploaded_at": "2027-01-20T18:04:11Z",
  "taken_at": "2027-01-18T07:41:12",   // from the photo's metadata: camera clock, NO time zone. null if unknown
  "camera": "FUJIFILM X-T5",           // make and model from the metadata. null if unknown
  "width": 4000,                        // pixels, as the photo is DISPLAYED (see "Orientation" below)
  "height": 3000,
  "status": "CLASSIFIED",               // PENDING | CLASSIFIED | FAILED
  "model_version": "0.3.0",             // null until classified
  "detections": [ /* Detection, in the order the model returned them */ ]
}

// Detection: one bird found on a photo
{
  "id": 77,
  "photo_id": 42,
  "box": { "x1": 1210, "y1": 640, "x2": 2105, "y2": 1730 },
  "detector_confidence": 0.91,
  "needs_review": false,                // true when the model is not sure about its best guess
  "species_id": "turdus_migratorius",   // the best guess (top[0]). null if that label is not in the species table
  "top": [                              // 1 to 5 guesses, best first
    {
      "label": "Turdus_migratorius",
      "common_name": "American Robin",
      "confidence": 0.94,               // 0 to 1
      "species_id": "turdus_migratorius",          // null if the label is not in the species table
      "scientific_name": "Turdus migratorius",     // the label with spaces when the species is unknown
      "colors": { "primary": ["brown", "red"], "accent": ["gray", "black", "yellow"] }
    }
  ],
  "review_status": "UNREVIEWED",        // UNREVIEWED | CONFIRMED | CORRECTED | REJECTED
  "confirmed_species": null,            // species id once CONFIRMED or CORRECTED, else null
  "confirmed": null                     // or { "species_id", "common_name", "scientific_name", "colors" } of the confirmed species
}

// PhotoSummary: one card on My photos
{
  "id": 42,
  "original_name": "IMG_0193.jpg",
  "uploaded_at": "2027-01-20T18:04:11Z",
  "status": "CLASSIFIED",
  "bird_count": 3,                      // detections that are not REJECTED
  // The next four describe the "lead bird": the first detection that is not REJECTED.
  // All four are null when there is none (no bird found, every bird rejected, or the photo FAILED).
  "common_name": "American Robin",      // its confirmed species' name, else its best guess
  "species_id": "turdus_migratorius",
  "colors": { "primary": ["brown", "red"], "accent": ["gray"] },
  "review_status": "UNREVIEWED"
}
```

**The status word on a My photos card** is worked out by the frontend, in this order:

1. `status` is not `CLASSIFIED`: "Didn't finish"
2. `bird_count` is 0: "No bird"
3. `review_status` is `UNREVIEWED`: "Needs review"
4. otherwise: "Spotted"

**Orientation.** Cameras often store a photo sideways with a note that says "rotate me". Browsers apply that note. So `width`, `height` and every `box` describe the photo **after** that rotation, which is how the browser shows `/file`. The model service rotates the image before it looks for birds; the backend uses the model's `image.width` and `image.height`; the thumbnail is rotated the same way.

### 4.2 Endpoints

| Request | Success | Failure |
| --- | --- | --- |
| `POST /api/photos` (multipart, field `file`) | `201` with a `Photo` | `400`, `413`, `415` |
| `GET /api/photos?show=&species=&limit=&cursor=` | `200` `{ items: PhotoSummary[], total, next_cursor }`, newest upload first | `400` |
| `GET /api/photos/{id}` | `200` with a `Photo` | `404` |
| `GET /api/photos/{id}/file` | `200` with the original bytes and their content type | `404` |
| `GET /api/photos/{id}/thumb` | `200` `image/jpeg`, at most 400 px on its long side | `404` |
| `POST /api/photos/{id}/classify` | `200` with the updated `Photo` | `404`, `409` |
| `DELETE /api/photos/{id}` | `204` | `404` |
| `PATCH /api/detections/{id}` with `{ "action", "species"? }` | `200` with the updated `Detection` | `400`, `404` |

**Upload**

- Accepts JPEG and PNG up to 20 MB. The type is checked from the file's first bytes, not from its name.
- The request waits for the model. The photo is saved first.
- **If the model service is down, slow or answers with an error, the upload still answers `201`**: the `Photo` has `status: "FAILED"`, no detections and `model_version: null`. The photo is kept, and `POST /api/photos/{id}/classify` tries again.
- `POST /api/photos/{id}/classify` works only on a `FAILED` photo (`409` otherwise). If the model fails again it answers `200` with `status` still `FAILED`.

**List filters**

| `show` | Photos returned |
| --- | --- |
| `all` (default) | every photo |
| `review` | at least one detection is `UNREVIEWED` |
| `spotted` | at least one detection is `CONFIRMED` or `CORRECTED` |
| `nobird` | `CLASSIFIED`, and no detection that is not `REJECTED` |

- `species={id}` keeps only photos with a detection whose `confirmed_species` is that id. It combines with `show`.
- A photo can match both `review` and `spotted`.

**Review** (`PATCH /api/detections/{id}`)

| `action` | `species` | Result |
| --- | --- | --- |
| `confirm` | not used | `CONFIRMED`; `confirmed_species` is the best guess. `400` if the best guess has no `species_id` |
| `correct` | a species id, required | `CORRECTED`; `confirmed_species` is that species. If it equals the best guess the result is `CONFIRMED`. `400` if the id is unknown |
| `reject` | not used | `REJECTED`; `confirmed_species` is `null` |
| `undo` | not used | back to `UNREVIEWED`; `confirmed_species` is `null` |

- Any action may follow any other; the newest one wins.
- A `CONFIRMED` or `CORRECTED` detection has exactly one sighting linked to it (section 6). Every other state has none. The backend adds, replaces or removes that sighting inside the same request.

**Delete** removes the photo, its files, its detections and the sightings linked to those detections.

**Images.** `/file` and `/thumb` answer with `Cache-Control: private, max-age=3600`. The frontend uses them directly as `<img src>`.

## 5. Birds

| Request | Success | Failure |
| --- | --- | --- |
| `GET /api/birds/{id}` | `200` with one full `Bird` | `404` |
| `GET /api/birds?q=&habitat=&limit=&cursor=` | `200` `{ items: BirdSummary[], total, next_cursor }` | `400` |

- A `Bird` is one record of `species-data/output/species_info.json`, returned unchanged. Its TypeScript type is `Bird` in `frontend/src/types/api.ts`. `appearance.colors` is `null` for 18 of the 854 birds, so clients must allow for it. Every other shape in this file (`BirdSummary`, a guess in `top`, `confirmed`, a `SightingRow`) always sends a `colors` object, with empty lists when the data has none.
- `q` matches the common name and the scientific name, anywhere in the name, ignoring case. An empty `q` matches every bird.
- `habitat` is one value of `habitat.primary`, for example `Forest`, compared ignoring case.
- The list is sorted by common name.

```jsonc
// BirdSummary
{
  "id": "turdus_migratorius",
  "common_name": "American Robin",
  "scientific_name": "Turdus migratorius",
  "family_common": "Thrushes",
  "habitat_primary": "Forest",          // may be null
  "colors": { "primary": ["brown", "red"], "accent": ["gray", "black", "yellow"] }
}
```

## 6. Sightings

A sighting is one time the user saw a species. There are two kinds:

- **from a photo**: made by the backend when a detection becomes `CONFIRMED` or `CORRECTED`; its time is the photo's `taken_at` (read as UTC, because the camera gives no time zone), or `uploaded_at` when that is unknown;
- **manual**: made with the + button; its time is now.

| Request | Success | Failure |
| --- | --- | --- |
| `GET /api/sightings` | `200` `{ "items": SightingRow[] }`, newest `last_seen` first | |
| `POST /api/sightings` with `{ "species_id" }` | `201` `{ "items": SightingRow[] }`: the whole list after adding one manual sighting | `400` unknown species |
| `DELETE /api/sightings/latest?species_id=` | `200` `{ "items": SightingRow[] }`: the whole list after removing the newest manual sighting of that species | `409` when there is none |

```jsonc
// SightingRow: one per species the user has seen. A species with no sightings has no row.
{
  "species_id": "turdus_migratorius",
  "name": "American Robin",
  "count": 3,                            // every sighting, both kinds
  "manual_count": 1,                     // only those made with +. The − button is disabled when this is 0
  "first_seen": "2027-01-18T07:41:12Z",
  "last_seen": "2027-01-20T18:04:11Z",
  "colors": { "primary": ["brown", "red"], "accent": ["gray", "black", "yellow"] }
}
```

Both writes answer with the whole list so the frontend can replace what it holds and never has to work out a count itself.

## 7. Model service

Runs on port 8100. No login: it is reachable only from the backend. Errors here are FastAPI's plain `{ "detail": "…" }`.

| Request | Success | Failure |
| --- | --- | --- |
| `GET /health` | `200` `{ "status": "ok", "model", "model_version", "device", "species_count" }` | `503` `{ "status": "loading" }` while the model is loading, `{ "status": "error", "detail" }` if loading failed |
| `POST /classify` (multipart, field `image`) | `200` with a `ClassifyResponse` | `413` larger than 20 MB; `415` not a JPEG or PNG; `503` model not loaded |

```jsonc
// ClassifyResponse
{
  "model_version": "0.3.0",
  "image": { "width": 4000, "height": 3000 },   // after rotating by the photo's orientation note
  "birds": [                                     // empty when no bird was found
    {
      "box": { "x1": 1210, "y1": 640, "x2": 2105, "y2": 1730 },   // whole pixels, inside the image
      "detector_confidence": 0.91,
      "needs_review": false,                     // true when the best confidence is below predict.low_conf
      "top": [                                   // up to 5, best first
        { "label": "Turdus_migratorius", "common_name": "American Robin", "confidence": 0.94 }
      ]
    }
  ]
}
```

- It wraps `Predictor.predict_all(img, k=5)` from `src/birdclf/predict.py`.
- The whole-frame guess (`found` is false) and boxes marked `not_bird` are left out, so `birds` holds real birds only.
- The backend sends the original file name as the part's filename.
- The model loads once at start-up, in the background, so `/health` answers `503` straight away and `200` once ready.

**Fake predictor.** With the environment variable `BIRDCLF_FAKE=1` no weights are loaded and the answer depends only on the file name:

| File name contains | `birds` |
| --- | --- |
| `empty` | none |
| `multi` | three: `Turdus_migratorius` 0.94, `Cyanocitta_cristata` 0.71 (`needs_review` true), `Cardinalis_cardinalis` 0.97 |
| anything else | one: `Turdus_migratorius` 0.94 |

With the fake, `/health` answers `{ "status": "ok", "model": "fake", "model_version": "fake", "device": "none", "species_count": 3 }`. Each fake bird carries five guesses so the "other guesses" card has something to show. Boxes are fixed fractions of the real image size.

## 8. Settings

| Part | Setting | Value in development |
| --- | --- | --- |
| Backend | `server.port` | `8180` |
| Backend | `spring.datasource.url` | `jdbc:postgresql://${DB_HOST:localhost}:5433/imageclassifier` (tests: `…_test`) |
| Backend | `app.upload-dir` | `../uploads` (that is `uploads/` at the repo root) |
| Backend | `app.species-file` | `../species-data/output/species_info.json` |
| Backend | `app.model-service.url` | `http://localhost:8100` |
| Backend | `app.model-service.timeout-seconds` | `120` |
| Backend | `spring.servlet.multipart.max-file-size`, `max-request-size` | `20MB`, `21MB` |
| Model service | `BIRDCLF_MODELS_DIR` | folder holding the weights; default `image-classifier-model/models` |
| Model service | `BIRDCLF_FAKE` | `1` for the fake predictor |
| Frontend | `VITE_API_BASE_URL` | empty (same origin, `/api` is proxied) |
| Frontend | `VITE_USE_MOCKS` | `true` to run on the mock API with nothing else started |
