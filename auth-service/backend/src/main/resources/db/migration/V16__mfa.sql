-- TOTP, WebAuthn, recovery codes, and short-lived WebAuthn challenges.
CREATE TABLE user_totp (
  user_id UUID PRIMARY KEY,
  secret VARCHAR(1000) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_used_step BIGINT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL,
  confirmed_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE webauthn_credentials (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  credential_id VARCHAR(1024) NOT NULL UNIQUE,
  public_key VARCHAR(2000) NOT NULL,
  algorithm VARCHAR(20) NOT NULL,
  sign_count BIGINT NOT NULL DEFAULT 0,
  name VARCHAR(200),
  transports VARCHAR(200),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL,
  last_used_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_webauthn_credentials_user ON webauthn_credentials (user_id);

CREATE TABLE mfa_recovery_codes (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  code_hash VARCHAR(128) NOT NULL,
  used_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_mfa_recovery_codes_user ON mfa_recovery_codes (user_id);

CREATE TABLE mfa_challenges (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  kind VARCHAR(40) NOT NULL,
  challenge VARCHAR(200) NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_mfa_challenges_expires ON mfa_challenges (expires_at);
