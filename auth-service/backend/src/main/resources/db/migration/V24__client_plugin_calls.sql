CREATE TABLE client_plugin_calls (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    device_id VARCHAR(200) NOT NULL,
    plugin_name VARCHAR(200) NOT NULL,
    usage_date DATE NOT NULL,
    calls BIGINT NOT NULL,
    reported_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_client_plugin_calls_device_plugin_date UNIQUE (user_id, device_id, plugin_name, usage_date),
    CONSTRAINT fk_client_plugin_calls_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_client_plugin_calls_plugin_name ON client_plugin_calls (plugin_name);
