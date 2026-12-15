import type { BuildRow, SubmissionRow, UpdateRow, Funnel, FailureRow, SessionRow } from "nitro-blocks-cloud-contract";
import { retention, type CloudApp, type CloudProject } from "nitro-blocks-cloud-contract";
import { windowStart } from "../lib/days.ts";

/** Read models for the dashboard. Every query is scoped by project. */

export async function listProjects(db: D1Database, orgId: string): Promise<CloudProject[]> {
  const { results } = await db
    .prepare(`SELECT id, slug, name, created_at FROM projects WHERE org_id = ?1 ORDER BY created_at`)
    .bind(orgId)
    .all<CloudProject>();
  return results;
}

export async function getProject(db: D1Database, orgId: string, projectId: string): Promise<CloudProject | null> {
  return db
    .prepare(`SELECT id, slug, name, created_at FROM projects WHERE org_id = ?1 AND id = ?2`)
    .bind(orgId, projectId)
    .first<CloudProject>();
}

export async function listApps(db: D1Database, projectId: string): Promise<CloudApp[]> {
  const { results } = await db
    .prepare(
      `SELECT id, platform, bundle_id, ingest_key, ota_server, ota_channels FROM apps WHERE project_id = ?1
       ORDER BY platform, bundle_id`,
    )
    .bind(projectId)
    .all<CloudApp>();
  return results;
}

const buildColumns = `b.id, b.app_id, a.platform, a.bundle_id, b.profile, b.distribution, b.status, b.version,
  b.build_number, b.git_commit, b.git_branch, b.git_dirty, b.runtime_fingerprint, b.embedded_sha256, b.embedded_size,
  b.artifact_kind, b.artifact_name, b.artifact_sha256, b.artifact_size, b.phases, b.error_code, b.error_message,
  b.log_summary, b.tool_version, b.started_at, b.finished_at`;

export async function listBuilds(
  db: D1Database,
  projectId: string,
  filter: { platform?: string; status?: string; limit?: number } = {},
): Promise<BuildRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${buildColumns} FROM builds b JOIN apps a ON a.id = b.app_id
       WHERE a.project_id = ?1 AND (?2 IS NULL OR a.platform = ?2) AND (?3 IS NULL OR b.status = ?3)
       ORDER BY b.started_at DESC LIMIT ?4`,
    )
    .bind(projectId, filter.platform ?? null, filter.status ?? null, filter.limit ?? 100)
    .all<BuildRow>();
  return results;
}

/** Build attempts per status, for the status tabs; respects the platform filter. */
export async function countBuildsByStatus(
  db: D1Database,
  projectId: string,
  platform?: string,
): Promise<Record<string, number>> {
  const { results } = await db
    .prepare(
      `SELECT b.status, COUNT(*) AS count FROM builds b JOIN apps a ON a.id = b.app_id
       WHERE a.project_id = ?1 AND (?2 IS NULL OR a.platform = ?2) GROUP BY b.status`,
    )
    .bind(projectId, platform ?? null)
    .all<{ status: string; count: number }>();
  return Object.fromEntries(results.map((row) => [row.status, row.count]));
}

export async function getBuildDetail(db: D1Database, projectId: string, buildId: string) {
  const build = await db
    .prepare(`SELECT ${buildColumns} FROM builds b JOIN apps a ON a.id = b.app_id WHERE a.project_id = ?1 AND b.id = ?2`)
    .bind(projectId, buildId)
    .first<BuildRow>();
  if (!build) return null;
  const [runtime, artifacts, submissions, siblings] = await db.batch([
    db
      .prepare(`SELECT * FROM runtimes WHERE app_id = ?1 AND fingerprint = ?2`)
      .bind(build.app_id, build.runtime_fingerprint ?? ""),
    db
      .prepare(
        `SELECT id, kind, file_name, size, sha256, status, created_at, expires_at FROM artifacts
         WHERE build_id = ?1 ORDER BY created_at DESC`,
      )
      .bind(buildId),
    db
      .prepare(
        `SELECT s.id, s.build_id, a.platform, b.version, b.build_number, s.store, s.track, s.status, s.attempt,
           s.store_url, s.message, s.started_at, s.finished_at
         FROM submissions s JOIN builds b ON b.id = s.build_id JOIN apps a ON a.id = b.app_id
         WHERE s.build_id = ?1 ORDER BY s.started_at DESC`,
      )
      .bind(buildId),
    db
      .prepare(
        `SELECT id, version, build_number, status, started_at FROM builds
         WHERE app_id = ?1 AND runtime_fingerprint = ?2 AND id != ?3 ORDER BY started_at DESC LIMIT 10`,
      )
      .bind(build.app_id, build.runtime_fingerprint ?? "", buildId),
  ]);
  return {
    build,
    runtime: (runtime?.results[0] ?? null) as Record<string, string | number | null> | null,
    artifacts: (artifacts?.results ?? []) as {
      id: string;
      kind: string;
      file_name: string;
      size: number;
      sha256: string;
      status: string;
      created_at: string;
      expires_at: string;
    }[],
    submissions: (submissions?.results ?? []) as unknown as SubmissionRow[],
    sameFingerprint: (siblings?.results ?? []) as {
      id: string;
      version: string | null;
      build_number: string | null;
      status: string;
      started_at: string;
    }[],
  };
}

export async function listSubmissions(db: D1Database, projectId: string, limit = 100): Promise<SubmissionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.build_id, a.platform, b.version, b.build_number, s.store, s.track, s.status, s.attempt,
         s.store_url, s.message, s.started_at, s.finished_at
       FROM submissions s JOIN builds b ON b.id = s.build_id JOIN apps a ON a.id = b.app_id
       WHERE a.project_id = ?1 ORDER BY s.started_at DESC LIMIT ?2`,
    )
    .bind(projectId, limit)
    .all<SubmissionRow>();
  return results;
}

const updateColumns = `u.id, u.app_id, a.platform, a.bundle_id, u.channel, u.sequence, u.rollout, u.runtime_fingerprint,
  u.bundle_sha256, u.bundle_size, u.key_id, u.rollback_to, u.target_build_id, u.created_at, u.expires_at, u.source`;

/** The newest publication of each app and channel. */
export async function latestUpdates(db: D1Database, projectId: string): Promise<UpdateRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${updateColumns} FROM updates u JOIN apps a ON a.id = u.app_id
       WHERE a.project_id = ?1 AND u.sequence = (SELECT MAX(sequence) FROM updates WHERE app_id = u.app_id AND channel = u.channel)
       ORDER BY a.platform, u.channel`,
    )
    .bind(projectId)
    .all<UpdateRow>();
  return results;
}

export async function listChannels(db: D1Database, projectId: string) {
  const [updates, states, actions] = await db.batch([
    db
      .prepare(
        `SELECT ${updateColumns} FROM updates u JOIN apps a ON a.id = u.app_id WHERE a.project_id = ?1
         ORDER BY a.platform, u.channel, u.sequence DESC LIMIT 300`,
      )
      .bind(projectId),
    db
      .prepare(
        `SELECT c.app_id, a.platform, a.bundle_id, c.channel, c.sequence, c.etag, c.synced_at, c.error
         FROM channel_states c JOIN apps a ON a.id = c.app_id WHERE a.project_id = ?1 ORDER BY a.platform, c.channel`,
      )
      .bind(projectId),
    db
      .prepare(
        `SELECT r.id, r.app_id, r.channel, r.update_id, r.action, r.rollout, r.actor, r.result, r.created_at
         FROM rollout_actions r JOIN apps a ON a.id = r.app_id WHERE a.project_id = ?1
         ORDER BY r.created_at DESC LIMIT 100`,
      )
      .bind(projectId),
  ]);
  const funnels = await funnelsFor(
    db,
    ((updates?.results ?? []) as unknown as UpdateRow[]).map((update) => ({ appId: update.app_id, updateId: update.id })),
  );
  return {
    updates: (updates?.results ?? []) as unknown as UpdateRow[],
    states: (states?.results ?? []) as {
      app_id: string;
      platform: string;
      bundle_id: string;
      channel: string;
      sequence: number;
      etag: string | null;
      synced_at: string;
      error: string | null;
    }[],
    actions: (actions?.results ?? []) as {
      id: string;
      app_id: string;
      channel: string;
      update_id: string | null;
      action: string;
      rollout: number | null;
      actor: string;
      result: string;
      created_at: string;
    }[],
    funnels,
  };
}

function emptyFunnel(): Funnel {
  return {
    offered: 0,
    staged: 0,
    executed: 0,
    confirmed: 0,
    rejected: 0,
    rolledBack: 0,
    launchFailed: 0,
    sessions: 0,
    executedAttempts: 0,
    confirmedAttempts: 0,
  };
}

const funnelField: Record<string, keyof Funnel> = {
  ota_offered: "offered",
  ota_staged: "staged",
  ota_executed: "executed",
  ota_ready: "confirmed",
  ota_rejected: "rejected",
  ota_rolled_back: "rolledBack",
  launch_failed: "launchFailed",
  session_started: "sessions",
};

/**
 * Offered → staged → executed → confirmed, counted as distinct pseudonymous installs over the
 * 14-day detail window. Rejections, rollbacks and launch failures are counted the same way.
 */
export async function funnelsFor(
  db: D1Database,
  updates: { appId: string; updateId: string }[],
): Promise<Record<string, Funnel>> {
  const funnels: Record<string, Funnel> = {};
  if (updates.length === 0) return funnels;
  const { results } = await db
    .prepare(
      `SELECT e.update_key, e.type, COUNT(DISTINCT e.install_hash) AS installs, COUNT(*) AS events
       FROM events e JOIN json_each(?1) j ON e.app_id = json_extract(j.value, '$.appId')
         AND e.update_key = json_extract(j.value, '$.updateId')
       GROUP BY e.update_key, e.type`,
    )
    .bind(JSON.stringify(updates))
    .all<{ update_key: string; type: string; installs: number; events: number }>();
  for (const { updateId } of updates) funnels[updateId] = emptyFunnel();
  for (const row of results) {
    const funnel = funnels[row.update_key];
    const field = funnelField[row.type];
    if (!funnel || !field) continue;
    funnel[field] = row.installs;
    if (row.type === "ota_executed") funnel.executedAttempts = row.events;
    if (row.type === "ota_ready") funnel.confirmedAttempts = row.events;
  }
  return funnels;
}

export async function getUpdateDetail(db: D1Database, projectId: string, updateId: string, now = Date.now()) {
  const update = await db
    .prepare(`SELECT ${updateColumns} FROM updates u JOIN apps a ON a.id = u.app_id WHERE a.project_id = ?1 AND u.id = ?2`)
    .bind(projectId, updateId)
    .first<UpdateRow>();
  if (!update) return null;
  const since = windowStart(retention.detailDays, now);
  const [funnels, adoption, failures] = await Promise.all([
    funnelsFor(db, [{ appId: update.app_id, updateId }]),
    db
      .prepare(
        `SELECT COUNT(*) AS active,
           SUM(CASE WHEN last_update_id = ?3 THEN 1 ELSE 0 END) AS running,
           SUM(CASE WHEN last_bundle_source = 'embedded' THEN 1 ELSE 0 END) AS embedded,
           SUM(CASE WHEN last_bundle_source IS NULL OR last_bundle_source = 'unknown' THEN 1 ELSE 0 END) AS unknown
         FROM installations WHERE app_id = ?1 AND runtime_fingerprint = ?2 AND coalesce(last_session_at, last_seen_at) >= ?4`,
      )
      .bind(update.app_id, update.runtime_fingerprint, updateId, since)
      .first<{ active: number; running: number | null; embedded: number | null; unknown: number | null }>(),
    db
      .prepare(
        `SELECT type, detail, COUNT(*) AS events, COUNT(DISTINCT install_hash) AS installs FROM events
         WHERE app_id = ?1 AND update_key = ?2 AND type IN ('ota_rejected', 'ota_rolled_back', 'launch_failed', 'launch_fallback')
         GROUP BY type, detail ORDER BY events DESC`,
      )
      .bind(update.app_id, updateId)
      .all<{ type: string; detail: string | null; events: number; installs: number }>(),
  ]);
  return {
    update,
    funnel: funnels[updateId] ?? emptyFunnel(),
    adoption: {
      active: adoption?.active ?? 0,
      running: adoption?.running ?? 0,
      embedded: adoption?.embedded ?? 0,
      unknown: adoption?.unknown ?? 0,
      since,
    },
    failures: failures.results,
  };
}

export async function listLaunchFailures(db: D1Database, projectId: string, limit = 100): Promise<FailureRow[]> {
  const { results } = await db
    .prepare(
      `SELECT e.event_id, e.type, e.detail, e.update_key, e.attempt, e.occurred_at, e.received_at, e.session_id,
         a.platform, a.bundle_id, s.bundle_source AS session_bundle, s.update_id AS session_update, s.app_version,
         s.build_number
       FROM events e JOIN apps a ON a.id = e.app_id LEFT JOIN app_sessions s ON s.id = e.session_id AND s.app_id = e.app_id
       WHERE a.project_id = ?1 AND e.type IN ('ota_rejected', 'ota_rolled_back', 'launch_failed', 'launch_fallback')
       ORDER BY e.occurred_at DESC LIMIT ?2`,
    )
    .bind(projectId, limit)
    .all<FailureRow>();
  return results;
}

export async function listSessions(db: D1Database, projectId: string, limit = 100): Promise<SessionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id, a.platform, a.bundle_id, substr(s.install_hash, 1, 8) AS install, s.started_at, s.received_at,
         s.bundle_source, s.update_id, s.channel, s.app_version, s.build_number, s.os_version,
         EXISTS (SELECT 1 FROM events e WHERE e.app_id = s.app_id AND e.session_id = s.id AND e.type = 'ota_ready') AS confirmed,
         EXISTS (SELECT 1 FROM events e WHERE e.app_id = s.app_id AND e.session_id = s.id AND e.type = 'launch_failed') AS failed
       FROM app_sessions s JOIN apps a ON a.id = s.app_id WHERE a.project_id = ?1
       ORDER BY s.started_at DESC LIMIT ?2`,
    )
    .bind(projectId, limit)
    .all<SessionRow>();
  return results;
}

export async function getOverview(db: D1Database, projectId: string, now = Date.now()) {
  const dayAgo = new Date(now - 86_400_000).toISOString();
  const [builds, submissions, failures, failureEvents, apps, channels] = await Promise.all([
    listBuilds(db, projectId, { limit: 6 }),
    db
      .prepare(
        `SELECT s.id, s.build_id, a.platform, b.version, b.build_number, s.store, s.track, s.status, s.attempt,
           s.store_url, s.message, s.started_at, s.finished_at
         FROM submissions s JOIN builds b ON b.id = s.build_id JOIN apps a ON a.id = b.app_id
         WHERE a.project_id = ?1 AND s.status IN ('uploading', 'uploaded', 'processing', 'unknown')
         ORDER BY s.started_at DESC LIMIT 5`,
      )
      .bind(projectId)
      .all<SubmissionRow>(),
    db
      .prepare(
        `SELECT a.platform, e.update_key, e.type, COUNT(*) AS events FROM events e JOIN apps a ON a.id = e.app_id
         WHERE a.project_id = ?1 AND e.occurred_at >= ?2 AND e.type IN ('ota_rolled_back', 'launch_failed', 'launch_fallback')
         GROUP BY a.platform, e.update_key, e.type ORDER BY events DESC LIMIT 10`,
      )
      .bind(projectId, dayAgo)
      .all<{ platform: string; update_key: string; type: string; events: number }>(),
    // The total over every group: the list above keeps only the ten largest.
    db
      .prepare(
        `SELECT COUNT(*) AS events FROM events e JOIN apps a ON a.id = e.app_id
         WHERE a.project_id = ?1 AND e.occurred_at >= ?2 AND e.type IN ('ota_rolled_back', 'launch_failed', 'launch_fallback')`,
      )
      .bind(projectId, dayAgo)
      .first<{ events: number }>(),
    listApps(db, projectId),
    db
      .prepare(
        `SELECT c.channel, a.platform, c.sequence, c.synced_at, c.error FROM channel_states c JOIN apps a ON a.id = c.app_id
         WHERE a.project_id = ?1 ORDER BY a.platform, c.channel`,
      )
      .bind(projectId)
      .all<{ channel: string; platform: string; sequence: number; synced_at: string; error: string | null }>(),
  ]);
  return {
    builds,
    pendingSubmissions: submissions.results,
    failures: failures.results,
    failureEvents: failureEvents?.events ?? 0,
    apps,
    channels: channels.results,
  };
}
