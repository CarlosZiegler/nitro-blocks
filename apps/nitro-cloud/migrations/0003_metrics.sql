-- Commit time of a build, for the commit-to-testers lead time, and indexes for the dashboard metrics.
-- Session lookups in events always match the app too: a session id is sent by the device.
ALTER TABLE builds ADD COLUMN git_committed_at TEXT;

CREATE INDEX installations_last_seen ON installations (app_id, last_seen_at);
CREATE INDEX events_session_type ON events (app_id, session_id, type);
