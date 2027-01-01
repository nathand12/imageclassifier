-- The user looked at the bird in the review and could not say what it is. It still waits for a name,
-- but in a list of its own, not in the review. Every other answer takes the mark away again.
ALTER TABLE detection ADD COLUMN not_sure BOOLEAN NOT NULL DEFAULT FALSE;
