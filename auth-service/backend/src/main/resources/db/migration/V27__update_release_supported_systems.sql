-- Operating-system versions a published desktop release supports, one per line.
ALTER TABLE update_releases ADD COLUMN supported_systems TEXT;
