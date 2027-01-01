-- Bursts are grouped by the app, by how much their birds look alike (see BurstGroups).

-- What the bird looks like to the model: 768 little-endian float32 numbers, a vector of length 1.
ALTER TABLE detection ADD COLUMN fingerprint   BYTEA;
-- The birds of a group that are the same bird share this number (the lowest detection id of them).
ALTER TABLE detection ADD COLUMN same_bird_id  BIGINT;
-- The name an unsure bird has from a sure photo of the same bird. Not an answer of the user.
ALTER TABLE detection ADD COLUMN group_species VARCHAR(255);
CREATE INDEX detection_same_bird_idx ON detection (same_bird_id) WHERE same_bird_id IS NOT NULL;

-- The user made or changed the group, or took the photo out of one: the app leaves it alone.
ALTER TABLE photo ADD COLUMN grouped_by_hand BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE photo SET grouped_by_hand = TRUE WHERE group_id IS NOT NULL;
-- Photos that may show the same bird share this number (the lowest photo id of them).
ALTER TABLE photo ADD COLUMN suggestion_id BIGINT;
CREATE INDEX photo_suggestion_idx ON photo (user_id, suggestion_id) WHERE suggestion_id IS NOT NULL;

-- "Not the same bird", said by the user. photo_a is the lower id.
CREATE TABLE photo_not_same (
    photo_a BIGINT NOT NULL REFERENCES photo(id) ON DELETE CASCADE,
    photo_b BIGINT NOT NULL REFERENCES photo(id) ON DELETE CASCADE,
    PRIMARY KEY (photo_a, photo_b)
);
CREATE INDEX photo_not_same_b_idx ON photo_not_same (photo_b);
