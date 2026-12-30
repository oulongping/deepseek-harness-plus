-- Administrator-supplied rollback reason for a release that reinstates an earlier version.
ALTER TABLE update_releases ADD COLUMN rollback_reason VARCHAR(1000);
