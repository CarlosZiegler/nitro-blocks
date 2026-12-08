-- Project tokens keep their existing IDs and digests. Account tokens belong to one administrator.
CREATE TABLE api_tokens_v2 (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
  account_org_id TEXT REFERENCES organizations (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT,
  CHECK (
    (project_id IS NOT NULL AND account_org_id IS NULL) OR
    (project_id IS NULL AND account_org_id IS NOT NULL AND created_by IS NOT NULL)
  )
);
INSERT INTO api_tokens_v2 (id, project_id, name, token_hash, prefix, scopes, created_by, created_at, last_used_at, revoked_at)
SELECT id, project_id, name, token_hash, prefix, scopes, created_by, created_at, last_used_at, revoked_at FROM api_tokens;
DROP TABLE api_tokens;
ALTER TABLE api_tokens_v2 RENAME TO api_tokens;
CREATE INDEX api_tokens_project ON api_tokens (project_id, created_at);
CREATE INDEX api_tokens_account ON api_tokens (account_org_id, created_by, created_at);

-- Keep identifiers after revocation. Payloads, credentials and display names are never recorded.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  org_id TEXT NOT NULL,
  project_id TEXT,
  actor_user_id TEXT,
  actor_token_id TEXT,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX audit_log_project ON audit_log (project_id, created_at);

CREATE TABLE token_auth_failures (
  client_hash TEXT PRIMARY KEY,
  minute INTEGER NOT NULL,
  failures INTEGER NOT NULL
);
CREATE INDEX token_auth_failures_minute ON token_auth_failures (minute);
