-- Nitro Cloud schema v1. One organization per installation; projects group the iOS and Android apps.
-- Timestamps are ISO 8601 UTC strings. IDs born on a producer (builds, submissions, updates,
-- sessions, events) are UUIDv7 and make retries idempotent.

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  github_id INTEGER UNIQUE,
  login TEXT NOT NULL,
  name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE memberships (
  org_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'publisher', 'admin')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, user_id)
);

-- Browser sessions. Only the SHA-256 of the cookie value is stored.
CREATE TABLE web_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- GitHub OAuth state and PKCE verifier, valid for ten minutes.
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (org_id, slug)
);

-- One row per store binary identity: bundle/application id and platform.
-- The ingest key is public by design: it ships inside the app and only allows event ingestion.
CREATE TABLE apps (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  bundle_id TEXT NOT NULL,
  ingest_key TEXT NOT NULL UNIQUE,
  ota_server TEXT,
  ota_channels TEXT NOT NULL DEFAULT '["production"]',
  created_at TEXT NOT NULL,
  UNIQUE (bundle_id, platform)
);

-- API tokens for nitro-ship and CI. Only the SHA-256 is stored; the prefix helps people find a token.
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);

-- Compatibility identity. Several builds can share one fingerprint.
CREATE TABLE runtimes (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  framework_id TEXT NOT NULL,
  hbc_version INTEGER NOT NULL,
  descriptor_source TEXT NOT NULL,
  hermes_revision TEXT,
  sdk_version TEXT,
  layout_provider TEXT,
  first_seen_at TEXT NOT NULL,
  PRIMARY KEY (app_id, fingerprint)
);

-- One row per build attempt, including attempts that fail before an artifact exists.
CREATE TABLE builds (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  profile TEXT NOT NULL,
  distribution TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed', 'canceled')),
  version TEXT,
  build_number TEXT,
  git_commit TEXT,
  git_branch TEXT,
  git_dirty INTEGER,
  runtime_fingerprint TEXT,
  embedded_sha256 TEXT,
  embedded_size INTEGER,
  artifact_kind TEXT,
  artifact_name TEXT,
  artifact_sha256 TEXT,
  artifact_size INTEGER,
  phases TEXT NOT NULL DEFAULT '[]',
  error_code TEXT,
  error_message TEXT,
  log_summary TEXT,
  tool_version TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX builds_app_started ON builds (app_id, started_at DESC);
CREATE INDEX builds_fingerprint ON builds (app_id, runtime_fingerprint);

-- Private R2 objects. The file becomes downloadable only after size and checksum are verified.
CREATE TABLE artifacts (
  id TEXT PRIMARY KEY,
  build_id TEXT NOT NULL REFERENCES builds (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'complete')),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX artifacts_build ON artifacts (build_id);

CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  build_id TEXT NOT NULL REFERENCES builds (id) ON DELETE CASCADE,
  store TEXT NOT NULL,
  track TEXT,
  status TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  store_url TEXT,
  message TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX submissions_build ON submissions (build_id);

-- Signed OTA publications. The confirmed channel pointer on the OTA server stays the source of truth.
CREATE TABLE updates (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  rollout INTEGER NOT NULL,
  runtime_fingerprint TEXT NOT NULL,
  bundle_sha256 TEXT,
  bundle_size INTEGER,
  key_id TEXT,
  rollback_to TEXT,
  target_build_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  source TEXT NOT NULL CHECK (source IN ('ship', 'ota-sync')),
  UNIQUE (app_id, channel, sequence)
);

-- Last confirmed read of each channel on the OTA server.
CREATE TABLE channel_states (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  etag TEXT,
  synced_at TEXT NOT NULL,
  error TEXT,
  PRIMARY KEY (app_id, channel)
);

-- Audit trail of channel changes: publications reported by nitro-ship and sequences observed on sync.
CREATE TABLE rollout_actions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  update_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('publish', 'rollback', 'observed')),
  rollout INTEGER,
  actor TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX rollout_actions_channel ON rollout_actions (app_id, channel, created_at DESC);

-- Pseudonymous installs (salted hash of a random per-app id), kept 14 days after the last activity.
CREATE TABLE installations (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  install_hash TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  os_version TEXT,
  app_version TEXT,
  build_number TEXT,
  runtime_fingerprint TEXT,
  last_bundle_source TEXT,
  last_update_id TEXT,
  PRIMARY KEY (app_id, install_hash)
);

-- One row per process launch: the code that actually ran. 14-day detail.
CREATE TABLE app_sessions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  install_hash TEXT NOT NULL,
  started_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  bundle_source TEXT NOT NULL,
  update_id TEXT,
  bundle_sha256 TEXT,
  runtime_fingerprint TEXT,
  channel TEXT,
  app_version TEXT,
  build_number TEXT,
  os_version TEXT
);
CREATE INDEX app_sessions_started ON app_sessions (app_id, started_at DESC);

-- Raw device events, deduplicated by (app, event id). 14-day detail.
-- update_key is the update an event counts toward: the update id, `embedded`, `unknown` or `none`.
CREATE TABLE events (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  install_hash TEXT NOT NULL,
  type TEXT NOT NULL,
  update_key TEXT NOT NULL,
  attempt INTEGER,
  detail TEXT,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (app_id, event_id)
);
CREATE INDEX events_update ON events (app_id, update_key, type);
CREATE INDEX events_session ON events (session_id);
CREATE INDEX events_received ON events (app_id, received_at);

-- Daily counts kept 90 days. Maintained by a trigger, so a duplicate (ignored) insert never counts.
CREATE TABLE daily_metrics (
  day TEXT NOT NULL,
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  update_key TEXT NOT NULL,
  type TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, app_id, update_key, type)
);

CREATE TRIGGER events_daily_metrics AFTER INSERT ON events
BEGIN
  INSERT INTO daily_metrics (day, app_id, update_key, type, count)
  VALUES (substr(NEW.occurred_at, 1, 10), NEW.app_id, NEW.update_key, NEW.type, 1)
  ON CONFLICT (day, app_id, update_key, type) DO UPDATE SET count = count + 1;
END;
