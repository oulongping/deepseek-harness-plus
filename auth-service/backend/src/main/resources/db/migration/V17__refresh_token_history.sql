-- Hashes of rotated refresh tokens retained for reuse detection.
CREATE TABLE oauth2_refresh_token_history (
  token_hash VARCHAR(120) PRIMARY KEY,
  authorization_id VARCHAR(100) NOT NULL,
  principal_name VARCHAR(200),
  client_id VARCHAR(100),
  recorded_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_refresh_token_history_authorization ON oauth2_refresh_token_history (authorization_id);
CREATE INDEX idx_refresh_token_history_principal ON oauth2_refresh_token_history (principal_name);
