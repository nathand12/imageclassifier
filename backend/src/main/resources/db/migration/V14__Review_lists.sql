-- The name the user said "no" to. The bird waits for another one, in a list of its own. Every other
-- answer clears it.
ALTER TABLE detection ADD COLUMN wrong_species VARCHAR(255);
