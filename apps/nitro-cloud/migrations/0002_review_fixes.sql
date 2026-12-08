ALTER TABLE oauth_states ADD COLUMN browser_hash TEXT;

CREATE TABLE ingest_quotas (
  scope TEXT NOT NULL,
  minute INTEGER NOT NULL,
  batches INTEGER NOT NULL,
  PRIMARY KEY (scope, minute)
);
CREATE INDEX ingest_quotas_minute ON ingest_quotas (minute);

CREATE TABLE artifact_deletions (
  r2_key TEXT PRIMARY KEY,
  expired_at TEXT NOT NULL,
  retry_at TEXT NOT NULL,
  revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16))))
);
CREATE INDEX artifact_deletions_retry ON artifact_deletions (retry_at, expired_at);
CREATE INDEX artifacts_expiry ON artifacts (expires_at);

ALTER TABLE installations ADD COLUMN last_session_at TEXT;

-- Repair the adoption snapshot from the newest retained session before applying the new ordering rule.
WITH latest AS (
  SELECT *, row_number() OVER (PARTITION BY app_id, install_hash ORDER BY started_at DESC, id DESC) AS position
  FROM app_sessions
)
UPDATE installations AS i
SET (last_session_at, last_bundle_source, last_update_id, os_version, app_version, build_number, runtime_fingerprint) =
    (s.started_at, s.bundle_source, s.update_id, s.os_version, s.app_version, s.build_number, coalesce(s.runtime_fingerprint, i.runtime_fingerprint))
FROM latest AS s
WHERE s.position = 1 AND s.app_id = i.app_id AND s.install_hash = i.install_hash;

CREATE TRIGGER sessions_update_installation AFTER INSERT ON app_sessions
BEGIN
  INSERT INTO installations (app_id, install_hash, first_seen_at, last_seen_at, os_version, app_version,
     build_number, runtime_fingerprint, last_bundle_source, last_update_id, last_session_at)
  VALUES (NEW.app_id, NEW.install_hash, NEW.received_at, NEW.received_at, NEW.os_version, NEW.app_version,
     NEW.build_number, NEW.runtime_fingerprint, NEW.bundle_source, NEW.update_id, NEW.started_at)
  ON CONFLICT (app_id, install_hash) DO UPDATE SET
    last_seen_at = max(installations.last_seen_at, excluded.last_seen_at),
    os_version = excluded.os_version,
    app_version = excluded.app_version,
    build_number = excluded.build_number,
    runtime_fingerprint = coalesce(excluded.runtime_fingerprint, installations.runtime_fingerprint),
    last_bundle_source = excluded.last_bundle_source,
    last_update_id = excluded.last_update_id,
    last_session_at = excluded.last_session_at
  WHERE installations.last_session_at IS NULL OR excluded.last_session_at > installations.last_session_at;
  UPDATE installations SET last_seen_at = max(last_seen_at, NEW.received_at)
  WHERE app_id = NEW.app_id AND install_hash = NEW.install_hash AND last_seen_at < NEW.received_at;
END;
