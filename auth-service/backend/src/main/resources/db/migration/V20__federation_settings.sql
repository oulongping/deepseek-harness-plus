-- Database overrides for OIDC, LDAP, and SAML identity federation settings.
CREATE TABLE federation_settings (
    id INTEGER NOT NULL,
    payload TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);
