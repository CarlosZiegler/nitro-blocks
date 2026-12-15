import { retention } from "nitro-blocks-cloud-contract";
import { daysAgo, nowIso, type Env } from "./http.ts";

export interface RetentionResult {
  events: number;
  sessions: number;
  installations: number;
  metrics: number;
  artifacts: number;
  crashes: number;
  crashGroups: number;
  sourceMaps: number;
}

/** A store build can stay installed long after release, so its source map is kept a year. */
export const sourceMapRetentionDays = 365;

type RetentionBindings = Pick<Env, "DB"> & { ARTIFACTS: Pick<R2Bucket, "delete"> };

const artifactRetryMs = 15 * 60_000;

async function deleteExpiredObjects(env: RetentionBindings, now: number): Promise<void> {
  const cutoff = nowIso(now);
  const due = await env.DB
    .prepare(`SELECT r2_key, revision FROM artifact_deletions WHERE retry_at <= ?1 ORDER BY retry_at, expired_at LIMIT 200`)
    .bind(cutoff)
    .all<{ r2_key: string; revision: string }>();
  const revisions = JSON.stringify(due.results.map((row) => [row.r2_key, row.revision]));
  const selected = `(r2_key, revision) IN (SELECT value ->> 0, value ->> 1 FROM json_each(?1))`;
  if (due.results.length > 0) {
    try {
      await env.ARTIFACTS.delete(due.results.map((row) => row.r2_key));
      await env.DB.prepare(`DELETE FROM artifact_deletions WHERE ${selected}`)
        .bind(revisions)
        .run();
    } catch {
      await env.DB
        .prepare(`UPDATE artifact_deletions SET retry_at = ?2 WHERE ${selected}`)
        .bind(revisions, nowIso(now + artifactRetryMs))
        .run();
      console.warn("nitro-cloud: artifact deletion failed; will retry", { count: due.results.length });
    }
  }
  const backlog = await env.DB
    .prepare(`SELECT COUNT(*) AS pending, MIN(expired_at) AS oldest FROM artifact_deletions`)
    .first<{ pending: number; oldest: string | null }>();
  if (backlog?.oldest) {
    console.warn("nitro-cloud: artifact deletion backlog", {
      pending: backlog.pending,
      oldestAgeSeconds: Math.max(0, Math.floor((now - Date.parse(backlog.oldest)) / 1000)),
    });
  }
}

/** Commits database retention and records pending object deletions before contacting R2. */
export async function applyRetention(env: RetentionBindings, now = Date.now()): Promise<RetentionResult> {
  const detailCutoff = daysAgo(retention.detailDays, now);
  const aggregateCutoff = daysAgo(retention.aggregateDays, now).slice(0, 10);
  const cutoff = nowIso(now);
  const sourceMapCutoff = daysAgo(sourceMapRetentionDays, now);
  const results = await env.DB.batch([
    env.DB.prepare(`DELETE FROM events WHERE received_at < ?1`).bind(detailCutoff),
    env.DB.prepare(`DELETE FROM app_sessions WHERE received_at < ?1`).bind(detailCutoff),
    env.DB.prepare(`DELETE FROM installations WHERE last_seen_at < ?1`).bind(detailCutoff),
    env.DB.prepare(`DELETE FROM daily_metrics WHERE day < ?1`).bind(aggregateCutoff),
    env.DB.prepare(`INSERT OR IGNORE INTO artifact_deletions (r2_key, expired_at, retry_at)
      SELECT r2_key, expires_at, expires_at FROM artifacts WHERE expires_at <= ?1`).bind(cutoff),
    env.DB.prepare(`DELETE FROM artifacts WHERE expires_at <= ?1`).bind(cutoff),
    env.DB.prepare(`DELETE FROM web_sessions WHERE expires_at < ?1`).bind(cutoff),
    env.DB.prepare(`DELETE FROM oauth_states WHERE expires_at < ?1`).bind(cutoff),
    env.DB.prepare(`DELETE FROM ingest_quotas WHERE minute < ?1`).bind(Math.floor(now / 60_000) - 60),
    env.DB.prepare(`DELETE FROM crashes WHERE received_at < ?1`).bind(detailCutoff),
    env.DB.prepare(`DELETE FROM crash_groups WHERE last_seen_at < ?1`).bind(daysAgo(retention.aggregateDays, now)),
    env.DB.prepare(`INSERT OR IGNORE INTO artifact_deletions (r2_key, expired_at, retry_at)
      SELECT r2_key, ?2, ?2 FROM source_maps WHERE uploaded_at < ?1`).bind(sourceMapCutoff, cutoff),
    env.DB.prepare(`DELETE FROM source_maps WHERE uploaded_at < ?1`).bind(sourceMapCutoff),
    env.DB.prepare(`DELETE FROM token_auth_failures WHERE minute < ?1`).bind(Math.floor(now / 60_000) - 60),
  ]);
  await deleteExpiredObjects(env, now).catch(() => {
    console.warn("nitro-cloud: could not process pending artifact deletions");
  });
  const changes = (index: number) => results[index]?.meta.changes ?? 0;
  return {
    events: changes(0),
    sessions: changes(1),
    installations: changes(2),
    metrics: changes(3),
    artifacts: changes(5),
    crashes: changes(9),
    crashGroups: changes(10),
    sourceMaps: changes(12),
  };
}
