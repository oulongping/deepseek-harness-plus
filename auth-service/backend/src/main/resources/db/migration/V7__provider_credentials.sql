CREATE TABLE provider_credentials (
    provider_id VARCHAR(120) NOT NULL,
    api_key VARCHAR(2000) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (provider_id)
);
