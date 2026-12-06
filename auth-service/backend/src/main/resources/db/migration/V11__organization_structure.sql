CREATE TABLE org_departments (
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (name)
);

CREATE TABLE org_teams (
    department VARCHAR(120) NOT NULL,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (department, name),
    CONSTRAINT fk_org_teams_department FOREIGN KEY (department) REFERENCES org_departments (name) ON DELETE CASCADE
);

INSERT INTO org_departments (name, created_at)
SELECT seeded.department, NOW()
FROM (
    SELECT department
    FROM users
    WHERE department IS NOT NULL AND btrim(department) <> ''
    UNION
    SELECT department
    FROM org_quotas
    WHERE btrim(department) <> ''
) seeded
WHERE NOT EXISTS (
    SELECT 1 FROM org_departments existing WHERE existing.name = seeded.department
);

INSERT INTO org_teams (department, name, created_at)
SELECT seeded.department, seeded.team, NOW()
FROM (
    SELECT DISTINCT u.department, u.team
    FROM users u
    JOIN org_departments d ON d.name = u.department
    WHERE u.team IS NOT NULL AND btrim(u.team) <> ''
) seeded
WHERE NOT EXISTS (
    SELECT 1
    FROM org_teams existing
    WHERE existing.department = seeded.department AND existing.name = seeded.team
);
