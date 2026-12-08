-- Crash reporting (device envelope schema 2): the hardware model of each session, crash detail,
-- crash groups and the source maps that resolve Hermes bytecode frames.

ALTER TABLE app_sessions ADD COLUMN device_model TEXT;
ALTER TABLE installations ADD COLUMN device_model TEXT;

-- Same rule as 0002: only a newer session moves an install's snapshot, now with its device model.
DROP TRIGGER sessions_update_installation;
CREATE TRIGGER sessions_update_installation AFTER INSERT ON app_sessions
BEGIN
  INSERT INTO installations (app_id, install_hash, first_seen_at, last_seen_at, os_version, app_version,
     build_number, runtime_fingerprint, last_bundle_source, last_update_id, last_session_at, device_model)
  VALUES (NEW.app_id, NEW.install_hash, NEW.received_at, NEW.received_at, NEW.os_version, NEW.app_version,
     NEW.build_number, NEW.runtime_fingerprint, NEW.bundle_source, NEW.update_id, NEW.started_at, NEW.device_model)
  ON CONFLICT (app_id, install_hash) DO UPDATE SET
    last_seen_at = max(installations.last_seen_at, excluded.last_seen_at),
    os_version = excluded.os_version,
    app_version = excluded.app_version,
    build_number = excluded.build_number,
    runtime_fingerprint = coalesce(excluded.runtime_fingerprint, installations.runtime_fingerprint),
    last_bundle_source = excluded.last_bundle_source,
    last_update_id = excluded.last_update_id,
    last_session_at = excluded.last_session_at,
    device_model = coalesce(excluded.device_model, installations.device_model)
  WHERE installations.last_session_at IS NULL OR excluded.last_session_at > installations.last_session_at;
  UPDATE installations SET last_seen_at = max(last_seen_at, NEW.received_at)
  WHERE app_id = NEW.app_id AND install_hash = NEW.install_hash AND last_seen_at < NEW.received_at;
END;

-- One row per fingerprint and app: the hash of the crash class, exception type and top in-app frames.
-- Kept 90 days after the last occurrence; the counters survive the 14-day crash detail.
CREATE TABLE crash_groups (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  fatal INTEGER NOT NULL,
  exception_type TEXT,
  culprit TEXT,
  occurrences INTEGER NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (app_id, id)
);
CREATE INDEX crash_groups_last_seen ON crash_groups (last_seen_at);

-- One row per crash event, with the release it ran and its frames after symbolication. 14-day detail.
-- `session_id` is the session that crashed; with `attributed = 0` it is the reporting session instead.
CREATE TABLE crashes (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  install_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  fatal INTEGER NOT NULL,
  attributed INTEGER NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  app_version TEXT,
  build_number TEXT,
  update_key TEXT NOT NULL,
  bundle_source TEXT NOT NULL,
  update_id TEXT,
  bundle_sha256 TEXT,
  runtime_fingerprint TEXT,
  os_version TEXT,
  device_model TEXT,
  exception_type TEXT,
  exception_code TEXT,
  signal TEXT,
  message TEXT,
  frames TEXT NOT NULL DEFAULT '[]',
  symbolicated INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app_id, event_id)
);
CREATE INDEX crashes_group ON crashes (app_id, group_id, occurred_at);
CREATE INDEX crashes_session ON crashes (app_id, session_id, fatal);
CREATE INDEX crashes_install ON crashes (app_id, install_hash, fatal);
CREATE INDEX crashes_occurred ON crashes (app_id, occurred_at);
CREATE INDEX crashes_received ON crashes (received_at);

-- Source maps from bytecode offsets to the TypeScript sources, one per bundle digest, in private R2.
CREATE TABLE source_maps (
  app_id TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
  bundle_sha256 TEXT NOT NULL,
  build_id TEXT,
  update_id TEXT,
  r2_key TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL,
  PRIMARY KEY (app_id, bundle_sha256)
);
CREATE INDEX source_maps_uploaded ON source_maps (uploaded_at);
