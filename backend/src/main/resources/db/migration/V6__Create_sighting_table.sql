-- One row per time a user saw a species.
-- From a photo: detection_id is set. Manual (the + button): detection_id is null.
CREATE TABLE sighting (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES app_user(id),
    species_id   VARCHAR(255) NOT NULL REFERENCES species(id),
    -- Deleting a detection (or its photo) deletes its sighting too.
    detection_id BIGINT UNIQUE REFERENCES detection(id) ON DELETE CASCADE,
    seen_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX sighting_user_species_idx ON sighting (user_id, species_id);
