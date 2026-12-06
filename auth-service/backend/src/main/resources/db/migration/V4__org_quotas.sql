CREATE TABLE org_quotas (
    department VARCHAR(120) NOT NULL,
    monthly_tokens BIGINT NOT NULL,
    monthly_cost NUMERIC(14, 2) NOT NULL,
    over_limit_action VARCHAR(20) NOT NULL,
    degrade_model VARCHAR(120),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (department)
);
