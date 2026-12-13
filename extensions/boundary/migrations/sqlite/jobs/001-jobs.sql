-- The job queue of the checks: a random id, the check, its result codes. The asking user id stays only
-- until the job is done (check j runs in runAs for it); a row goes after an hour.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  sub TEXT,
  check_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open',
  result TEXT,
  asked_at INTEGER NOT NULL
);
CREATE INDEX jobs_state ON jobs (state, asked_at);
