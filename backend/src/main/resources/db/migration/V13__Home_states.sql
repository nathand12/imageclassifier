-- Where the user looks for birds: state and province codes ("FL" or "ME,NH,VT"), empty when not chosen.
-- It stands in for the place of a photo that has none (see LocalGuesses).
ALTER TABLE app_user ADD COLUMN home_states VARCHAR(255) NOT NULL DEFAULT '';
