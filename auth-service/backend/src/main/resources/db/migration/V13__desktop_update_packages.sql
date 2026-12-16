CREATE TABLE desktop_update_packages (
    id UUID NOT NULL,
    channel VARCHAR(40) NOT NULL,
    version VARCHAR(80) NOT NULL,
    target VARCHAR(40) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(120) NOT NULL,
    size BIGINT NOT NULL,
    sha512 VARCHAR(128) NOT NULL,
    content TEXT,
    object_key VARCHAR(500),
    uploaded_by VARCHAR(200) NOT NULL,
    uploaded_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_desktop_update_package UNIQUE (channel, version, target)
);

CREATE INDEX idx_desktop_update_packages_lookup ON desktop_update_packages (LOWER(channel), target, uploaded_at);
