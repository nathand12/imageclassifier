-- "User" and "Image" were awkward names (quoted, capitalised). Rename them.
ALTER TABLE "User"  RENAME TO app_user;
ALTER TABLE "Image" RENAME TO photo;

-- These moved to the detection table (V4): one photo can hold several birds.
ALTER TABLE photo DROP COLUMN confidence;
ALTER TABLE photo DROP COLUMN species;
-- The raw metadata text is replaced by the camera and taken_at columns below.
ALTER TABLE photo DROP COLUMN metadata;

ALTER TABLE photo RENAME COLUMN name TO original_name;

ALTER TABLE photo ALTER COLUMN user_id   SET NOT NULL;
ALTER TABLE photo ALTER COLUMN file_path SET NOT NULL;

ALTER TABLE photo ADD COLUMN thumb_path    VARCHAR(512);
ALTER TABLE photo ADD COLUMN width         INTEGER;
ALTER TABLE photo ADD COLUMN height        INTEGER;
-- Camera clock time, no time zone (EXIF has none).
ALTER TABLE photo ADD COLUMN taken_at      TIMESTAMP;
ALTER TABLE photo ADD COLUMN camera        VARCHAR(255);
ALTER TABLE photo ADD COLUMN uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT now();
-- PENDING, CLASSIFIED or FAILED
ALTER TABLE photo ADD COLUMN status        VARCHAR(20) NOT NULL DEFAULT 'PENDING';
ALTER TABLE photo ADD COLUMN model_version VARCHAR(50);

CREATE INDEX photo_user_uploaded_idx ON photo (user_id, uploaded_at DESC);

COMMENT ON COLUMN photo.width  IS 'Pixels as displayed, after applying the EXIF orientation';
COMMENT ON COLUMN photo.height IS 'Pixels as displayed, after applying the EXIF orientation';
COMMENT ON COLUMN photo.file_path IS 'Path of the stored file, relative to app.upload-dir';
COMMENT ON COLUMN photo.thumb_path IS 'Path of the cached thumbnail, relative to app.upload-dir. Null until first requested';
