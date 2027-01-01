-- Photos of the same bird, for example a burst. A group counts as one sighting. The number of a
-- group means nothing else, and a group with one photo left is the same as no group.
CREATE SEQUENCE photo_group_seq;
ALTER TABLE photo ADD COLUMN group_id BIGINT;

CREATE INDEX photo_group_idx ON photo (group_id) WHERE group_id IS NOT NULL;
