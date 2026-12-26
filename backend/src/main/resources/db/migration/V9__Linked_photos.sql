-- A linked photo stays in the user's own folder. The app keeps a preview (file_path), and cuts
-- each bird out of the original while it has it (crop_path).
ALTER TABLE photo     ADD COLUMN linked    BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE detection ADD COLUMN crop_path VARCHAR(512);
