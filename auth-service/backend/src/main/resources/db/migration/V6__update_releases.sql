CREATE TABLE update_releases (
    id UUID NOT NULL,
    channel VARCHAR(40) NOT NULL,
    version VARCHAR(80) NOT NULL,
    rollout_percent INTEGER NOT NULL,
    mandatory BOOLEAN NOT NULL,
    paused BOOLEAN NOT NULL,
    published_at DATE NOT NULL,
    deadline DATE,
    notes VARCHAR(1000),
    release_notes TEXT,
    created_by VARCHAR(120),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id)
);

CREATE INDEX idx_update_releases_created ON update_releases (created_at);
