CREATE TABLE client_plugin_installs (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    device_id VARCHAR(200) NOT NULL,
    plugin_name VARCHAR(200) NOT NULL,
    plugin_version VARCHAR(80),
    reported_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_client_plugin_installs_device_plugin UNIQUE (user_id, device_id, plugin_name),
    CONSTRAINT fk_client_plugin_installs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_client_plugin_installs_plugin_name ON client_plugin_installs (plugin_name);

ALTER TABLE plugin_catalog DROP COLUMN installs;
