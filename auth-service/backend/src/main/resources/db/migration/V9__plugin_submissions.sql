ALTER TABLE plugin_catalog ADD COLUMN submitted_by VARCHAR(200);
ALTER TABLE plugin_catalog ADD COLUMN submitted_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE plugin_artifacts (
    id UUID PRIMARY KEY,
    plugin_id UUID NOT NULL UNIQUE,
    filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size BIGINT NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    content TEXT NOT NULL,
    submitted_by VARCHAR(200) NOT NULL,
    submitted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT fk_plugin_artifacts_plugin FOREIGN KEY (plugin_id)
        REFERENCES plugin_catalog (id) ON DELETE CASCADE
);
