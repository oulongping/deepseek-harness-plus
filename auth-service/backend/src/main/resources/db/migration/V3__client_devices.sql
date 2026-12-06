CREATE TABLE client_devices (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    device_id VARCHAR(200) NOT NULL,
    device_name VARCHAR(200),
    platform VARCHAR(40),
    arch VARCHAR(40),
    app_version VARCHAR(80),
    policy_version VARCHAR(80),
    first_seen_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_client_devices_user_device UNIQUE (user_id, device_id),
    CONSTRAINT fk_client_devices_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_client_devices_last_seen ON client_devices (last_seen_at);
