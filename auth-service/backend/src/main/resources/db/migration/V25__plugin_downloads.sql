-- Per-version download counter for uploaded plugin artifacts.
ALTER TABLE plugin_catalog ADD COLUMN downloads BIGINT NOT NULL DEFAULT 0;
