-- Client diagnostics, personal access tokens, and per-device revocation.
CREATE TABLE client_diagnostics (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    device_id VARCHAR(200),
    device_name VARCHAR(200),
    platform VARCHAR(40),
    arch VARCHAR(40),
    app_version VARCHAR(80),
    kind VARCHAR(40) NOT NULL,
    message VARCHAR(2000),
    detail TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_client_diagnostics_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_client_diagnostics_created ON client_diagnostics (created_at);
CREATE INDEX idx_client_diagnostics_user ON client_diagnostics (user_id);

CREATE TABLE personal_access_tokens (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL,
    token_prefix VARCHAR(16) NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    last_used_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT uk_personal_access_tokens_hash UNIQUE (token_hash),
    CONSTRAINT fk_personal_access_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_personal_access_tokens_user ON personal_access_tokens (user_id);

ALTER TABLE client_devices ADD COLUMN revoked_at TIMESTAMP WITH TIME ZONE;
