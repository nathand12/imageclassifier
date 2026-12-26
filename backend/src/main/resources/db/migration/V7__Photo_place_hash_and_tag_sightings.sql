-- Where the photo was taken: from its GPS note, or a town the user chose.
ALTER TABLE photo ADD COLUMN latitude       DOUBLE PRECISION;
ALTER TABLE photo ADD COLUMN longitude      DOUBLE PRECISION;
ALTER TABLE photo ADD COLUMN place          VARCHAR(200);
-- SHA-256 of the file, to notice the same photo uploaded twice. Filled at start-up for older photos.
ALTER TABLE photo ADD COLUMN content_sha256 VARCHAR(64);

CREATE INDEX photo_user_hash_idx ON photo (user_id, content_sha256);

-- A bird the model is sure about now counts as seen without a click. Add the birds found before.
INSERT INTO sighting (user_id, species_id, detection_id, seen_at)
SELECT p.user_id, s.id, d.id, coalesce(p.taken_at AT TIME ZONE 'UTC', p.uploaded_at)
FROM detection d
JOIN photo p   ON p.id = d.photo_id
JOIN species s ON s.id = lower(d.top_label)
WHERE d.review_status = 'UNREVIEWED' AND NOT d.needs_review
  AND NOT EXISTS (SELECT 1 FROM sighting x WHERE x.detection_id = d.id);
