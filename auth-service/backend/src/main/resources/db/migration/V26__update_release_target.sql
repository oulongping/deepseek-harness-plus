-- Platform target of a published desktop update release; empty for legacy shared releases.
ALTER TABLE update_releases ADD COLUMN target VARCHAR(40);
