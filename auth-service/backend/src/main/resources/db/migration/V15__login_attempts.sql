-- Persistent sign-in failure counters and temporary lockouts.
CREATE TABLE login_attempts (
  username VARCHAR(200) PRIMARY KEY,
  failure_count INTEGER NOT NULL,
  first_failure_at TIMESTAMP WITH TIME ZONE NOT NULL,
  locked_until TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);
