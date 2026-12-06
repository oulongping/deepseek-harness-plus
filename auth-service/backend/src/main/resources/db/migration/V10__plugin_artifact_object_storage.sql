ALTER TABLE plugin_artifacts ADD COLUMN object_key VARCHAR(500);
ALTER TABLE plugin_artifacts ALTER COLUMN content DROP NOT NULL;
