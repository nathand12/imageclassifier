# Undo migrations

Each `V<n>U__*.sql` here reverses migration `V<n>` in `../migration`. Flyway runs undo
migrations only in its paid editions, so they live outside the `db/migration` folder that
Flyway scans, and are run by hand when a migration has to be rolled back.
