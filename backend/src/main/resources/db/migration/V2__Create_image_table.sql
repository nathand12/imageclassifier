CREATE TABLE IF NOT EXISTS "Image" (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT REFERENCES "User"(id),
    name        VARCHAR(255),
    file_path   VARCHAR(512),
    metadata    TEXT,
    confidence  DOUBLE PRECISION,
    species     VARCHAR(255)
);

COMMENT ON TABLE "Image" IS 'Stores classified image data';
COMMENT ON COLUMN "Image".id IS 'Unique identifier';
COMMENT ON COLUMN "Image".name IS 'Original file name';
COMMENT ON COLUMN "Image".file_path IS 'Stored file path on disk';
COMMENT ON COLUMN "Image".metadata IS 'Extracted EXIF/metadata as JSON';
COMMENT ON COLUMN "Image".confidence IS 'Classification confidence score';
COMMENT ON COLUMN "Image".species IS 'Classified species name';
