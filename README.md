# Bird Classifier

A web app that identifies the birds in your photos. Upload a photo (or a whole folder of them) and it
finds every bird, names the species, and lets you confirm or correct each guess. Confirmed birds go into
your sightings list, and each of the 854 US and Canada species has a field-guide page.

The species model is my own: BioCLIP 2 fine-tuned on 254k iNaturalist bird crops, behind a YOLO11x bird
detector. On a test set built to look like real camera shots (small, blurry, backlit birds) it gets
**85.1% top-1 and 92.8% top-5**.

**Stack:** React + TypeScript (Vite) · Spring Boot 4 (Java 21) + PostgreSQL · PyTorch model served
with FastAPI · Docker Compose

## Demo

**Identify a photo.** The model boxes each bird it finds. Click a bird to see its guess and confidence,
then confirm it.

![Uploading a photo with two birds, switching between them and confirming one](docs/screenshots/identify.gif)

**Upload a folder.** Photos upload two at a time; each is identified on its own and lands in My photos.

![Dropping eight photos at once and watching them get identified](docs/screenshots/folder-upload.gif)

**Field guide.** Search the 854 species and open a page built from open datasets. Each page takes its
colors from the bird.

![Searching for Blue Jay, scrolling its page and logging a sighting](docs/screenshots/field-guide.gif)

| Photo notes | My photos |
|---|---|
| ![Photo notes page](docs/screenshots/photo-notes.png) | ![My photos grid](docs/screenshots/my-photos.png) |
| **Browse** | **My sightings** |
| ![Browse page filtered to wetland birds](docs/screenshots/browse.png) | ![Sightings list](docs/screenshots/my-sightings.png) |

Full screenshots: [a bird page](docs/screenshots/bird-page.png) · [phone layout](docs/screenshots/phone-photo-notes.png) · [sign in](docs/screenshots/sign-in.png)

## How it fits together

```mermaid
flowchart LR
    B[Browser<br/>React + TypeScript] -->|/api, session cookie + CSRF| S[Spring Boot API]
    S -->|POST /classify| M[Model service<br/>FastAPI + PyTorch]
    S --> D[(PostgreSQL)]
    S --> U[(Uploaded photos)]
    J[species_info.json] -->|imported at start-up| S
```

- **Frontend** (`frontend/`): a single-page app styled as a field-guide binder. It talks only to the backend.
  It has a mock API (MSW) for working without a backend.
- **Backend** (`backend/`): accounts with server-side sessions and CSRF protection, photo storage, calls
  to the model, review of each detection (confirm, correct, reject, undo), sightings, and the species
  catalogue. Flyway manages the schema.
- **Model** (`image-classifier-model/`): detection, cropping, classification and calibration, plus the
  full training pipeline. [MODEL_CARD.md](image-classifier-model/MODEL_CARD.md) has the results and
  [ARCHITECTURE.md](image-classifier-model/ARCHITECTURE.md) the design decisions.
- **Species data** (`species-data/`): builds one record per species (size, colors, habitat, range,
  diet, population trend, conservation status, photo) by joining open datasets. Every value keeps its source.
- **API contract**: [docs/API.md](docs/API.md) defines every request and response between the parts.

## Model results

| Test set | Photos | Top-1 | Top-5 |
|---|---:|---:|---:|
| Field test (iNaturalist photos weighted to match my own camera shots) | 16,352 | 85.1% | 92.8% |
| Field hard (the hardest third of those) | 5,397 | 71.7% | 83.2% |
| CUB-200 (independent dataset) | 11,265 | 89.9% | 96.3% |

Training and test photos come from different photographers. When the model is less than 93% sure, it
flags the bird for review instead of guessing. At that threshold, the answers it accepts are 97% right.

## Running it

The trained weights (about 3 GB) are not in the repository, so the demo above is the easiest way to see
the app. To run the stack without them, the model service can give fixed answers:

```bash
cp .env.example .env          # set POSTGRES_PASSWORD, and BIRDCLF_FAKE=1 to run without weights
docker compose up -d --build  # then open http://localhost:8080
```

On a machine without an NVIDIA GPU, delete the `deploy:` block of the `model` service in
`docker-compose.yaml`. To run each part from source, see [backend/README.md](backend/README.md),
[frontend/README.md](frontend/README.md) and [image-classifier-model/SERVICE.md](image-classifier-model/SERVICE.md).

## Tests

```bash
cd backend && ./gradlew test                # API tests against a real PostgreSQL, model stubbed
cd frontend && npm test                     # Vitest + Testing Library, against the mock API
cd image-classifier-model && pytest         # no GPU or weights needed (also runs in CI)
```

## Data and licenses

- Training photos are research-grade iNaturalist observations under CC0, CC BY and CC BY-NC licenses,
  so the model is for non-commercial use.
- The detector, YOLO11x (Ultralytics), is AGPL-3.0. BioCLIP 2 is MIT.
- Species data comes from AVONET, Callaghan et al. 2021, the USGS Breeding Bird Survey, the Amniote
  life-history database, eBird, Wikidata and Wikipedia.
  [species-data/SOURCES.md](species-data/SOURCES.md) lists each source and its license.
- The photos in the demo are my own.
