CREATE TABLE auth_signing_keys (
    kid VARCHAR(120) NOT NULL,
    jwk VARCHAR(8000) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (kid)
);
