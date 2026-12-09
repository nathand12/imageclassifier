-- One row per species, filled at start-up from species_info.json.
CREATE TABLE species (
    id              VARCHAR(255) PRIMARY KEY,   -- lower-case label, e.g. turdus_migratorius
    label           VARCHAR(255) NOT NULL,      -- what the classifier predicts, e.g. Turdus_migratorius
    common_name     VARCHAR(255) NOT NULL,
    scientific_name VARCHAR(255) NOT NULL,
    family_common   VARCHAR(255),
    habitat_primary VARCHAR(255),
    colors          JSONB NOT NULL,             -- {"primary": [...], "accent": [...]}
    data            JSONB NOT NULL              -- the whole record, returned unchanged by GET /api/birds/{id}
);

CREATE INDEX species_common_name_idx ON species (common_name);

-- Remembers which species file was imported, so a restart can skip the import.
CREATE TABLE species_import (
    id            INTEGER PRIMARY KEY CHECK (id = 1),   -- always a single row
    file_sha256   VARCHAR(64) NOT NULL,
    species_count INTEGER NOT NULL,
    imported_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
