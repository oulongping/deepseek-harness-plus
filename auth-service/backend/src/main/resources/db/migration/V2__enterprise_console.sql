ALTER TABLE users ADD COLUMN department VARCHAR(120);
ALTER TABLE users ADD COLUMN team VARCHAR(120);

CREATE TABLE enterprise_settings (
    setting_key VARCHAR(80) NOT NULL,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (setting_key)
);

CREATE TABLE plugin_catalog (
    id UUID NOT NULL,
    name VARCHAR(200) NOT NULL,
    title VARCHAR(200) NOT NULL,
    version VARCHAR(80) NOT NULL,
    spec VARCHAR(500) NOT NULL,
    registry VARCHAR(500),
    description VARCHAR(1000),
    icon VARCHAR(40),
    tags VARCHAR(300),
    status VARCHAR(20) NOT NULL,
    installs INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

CREATE INDEX idx_plugin_catalog_name ON plugin_catalog (name);

CREATE TABLE user_quotas (
    user_id UUID NOT NULL,
    monthly_tokens BIGINT NOT NULL,
    monthly_cost NUMERIC(14, 2) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_quotas_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE usage_daily (
    id UUID NOT NULL,
    user_id UUID NOT NULL,
    model VARCHAR(120) NOT NULL,
    usage_date DATE NOT NULL,
    input_tokens BIGINT NOT NULL,
    output_tokens BIGINT NOT NULL,
    requests INTEGER NOT NULL,
    cost NUMERIC(14, 4) NOT NULL,
    source VARCHAR(40) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_usage_daily_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX idx_usage_daily_date ON usage_daily (usage_date);
CREATE INDEX idx_usage_daily_user_date ON usage_daily (user_id, usage_date);
