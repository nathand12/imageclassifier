-- One row per bird the model found on a photo.
CREATE TABLE detection (
    id                  BIGSERIAL PRIMARY KEY,
    photo_id            BIGINT NOT NULL REFERENCES photo(id) ON DELETE CASCADE,
    box_x1              INTEGER NOT NULL,
    box_y1              INTEGER NOT NULL,
    box_x2              INTEGER NOT NULL,
    box_y2              INTEGER NOT NULL,
    detector_confidence DOUBLE PRECISION NOT NULL,
    top_label           VARCHAR(255) NOT NULL,
    top_confidence      DOUBLE PRECISION NOT NULL,
    needs_review        BOOLEAN NOT NULL,
    -- The model's guesses exactly as returned: [{label, common_name, confidence}, ...]
    top_k               JSONB NOT NULL,
    -- UNREVIEWED, CONFIRMED, CORRECTED or REJECTED
    review_status       VARCHAR(20) NOT NULL DEFAULT 'UNREVIEWED',
    -- Species id (lower-case label) once CONFIRMED or CORRECTED
    confirmed_species   VARCHAR(255),
    reviewed_at         TIMESTAMPTZ
);

CREATE INDEX detection_photo_idx ON detection (photo_id);
