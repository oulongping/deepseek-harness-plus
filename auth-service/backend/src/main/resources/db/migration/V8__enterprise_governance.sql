-- Enterprise governance: custom roles and client local-usage records.

CREATE TABLE enterprise_roles (
    id UUID PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    description VARCHAR(500) NOT NULL,
    data_scope VARCHAR(20) NOT NULL,
    permissions VARCHAR(2000) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE custom_model_usage (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    device_id VARCHAR(200) NOT NULL,
    model VARCHAR(200) NOT NULL,
    usage_date DATE NOT NULL,
    local_tokens BIGINT NOT NULL,
    local_requests INTEGER NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE (user_id, device_id, usage_date, model)
);

CREATE INDEX idx_custom_model_usage_date ON custom_model_usage (usage_date);
