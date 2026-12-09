# Backend

A Spring Boot 4 (Java 21) service. The browser talks only to it, always under `/api`. It:

- signs users in with a server-side session (cookie `JSESSIONID`, no token) and protects writes with CSRF;
- stores uploaded photos on disk and their data in PostgreSQL;
- asks the model service (`POST /classify`) which birds are on a photo, and keeps the answer;
- lets the user confirm, correct or reject each bird, and keeps a list of sightings;
- serves the field guide (`species_info.json`, imported into the `species` table at start-up).

The exact request and response shapes are in `../docs/API.md`.

## Configure

1. Copy `src/main/resources/application-example.properties` to `src/main/resources/application.properties`.
2. Set the database password (and anything else that differs on your machine). Each key has a comment.
   `application.properties` is ignored by git because it holds the password.

You need PostgreSQL with an empty database (the tests use a second one; `docker compose up -d db` from
the repo root starts both) and, for real classification,
the model service on `app.model-service.url`. Without the model service everything else works; uploads
are saved with status `FAILED` and can be classified again later.

## Start

```bash
sh ./gradlew bootRun          # http://localhost:8180
```

On start, Flyway applies the migrations in `src/main/resources/db/migration` and the species importer
fills the `species` table from `app.species-file`. It remembers the hash of the file it imported, so
later starts skip the import.

## Test

```bash
sh ./gradlew test
```

The tests start the whole app with the `test` profile (`src/test/resources/application-test.properties`):
the test database, a temporary upload folder, and a stub in place of the model service. They need the
same PostgreSQL as the app but no model service and no Docker. User tables are emptied before every test;
the species table is filled once.

## Packages (`com.example.imageclassifier`)

| Package | What lives there |
| --- | --- |
| `config` | Security setup (sessions, CSRF, JSON 401/403), the typed `app.*` settings, the signed-in user |
| `controller` | One class per group of endpoints, and `ApiExceptionHandler`, which turns every error into the JSON error body |
| `dto` | The JSON shapes of the API (records) |
| `model` | Database entities (`User`, `Photo`, `Detection`, `Sighting`) and small enums |
| `repository` | Database access: Spring Data interfaces, plus plain SQL for species and sighting totals |
| `service` | The logic: `UploadService` and `ClassificationService` (upload and model), `PhotoService`, `ReviewService` (confirm/correct/reject/undo and their sightings), `SightingService`, `BirdService`, `SpeciesImporter`, `FileStorage`, `ThumbnailMaker`, `ExifReader`, and `ModelClient` (interface) with `HttpModelClient` |

Database migrations: V1 and V2 are the original tables; V3 renames them to `app_user` and `photo`; V4
`detection`; V5 `species`; V6 `sighting`. `db/undo/` holds the matching undo scripts (not run automatically).

## Try it with curl

The server wants the CSRF token in a header on every POST, PATCH and DELETE. It hands the token out as the
cookie `XSRF-TOKEN`; you copy it into the header `X-XSRF-TOKEN`. `-c jar -b jar` keeps cookies between calls.

```bash
B=http://localhost:8180
J=/tmp/jar.txt; rm -f $J
token() { awk '$6=="XSRF-TOKEN"{print $7}' $J; }      # reads the cookie value

curl -s -c $J -b $J $B/api/auth/csrf                  # sets the XSRF-TOKEN cookie

curl -s -c $J -b $J -X POST $B/api/auth/register \
  -H "X-XSRF-TOKEN: $(token)" -H 'Content-Type: application/json' \
  -d '{"username":"birder","email":"birder@example.com","password":"a-long-password"}'

curl -s -c $J -b $J -X POST $B/api/auth/login \
  -H "X-XSRF-TOKEN: $(token)" -H 'Content-Type: application/json' \
  -d '{"email":"birder@example.com","password":"a-long-password"}'
# Login changes the session and the CSRF token: always read the cookie again, as token() does.

curl -s -c $J -b $J -X POST $B/api/photos \
  -H "X-XSRF-TOKEN: $(token)" -F "file=@bird.jpg"      # 201 with the photo and its detections

curl -s -c $J -b $J "$B/api/photos"                    # list (GET needs no CSRF header)
curl -s -c $J -b $J "$B/api/birds?q=robin"
```

After logout the token cookie is removed; call `GET /api/auth/csrf` again before the next POST.
