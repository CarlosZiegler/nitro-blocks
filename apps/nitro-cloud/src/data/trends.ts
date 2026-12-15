import type { LaunchDay, AdoptionCurve, FailureReason, RollbackTotals, HealthCounts, VersionHealth, LaunchHealth, DeviceBreakdown } from "nitro-blocks-cloud-contract";
import { retention } from "nitro-blocks-cloud-contract";
import { dayRange, windowStart } from "../lib/days.ts";
import type { BuildRun, LeadTime } from "../lib/stats.ts";
import type { UpdateRow } from "nitro-blocks-cloud-contract";

/**
 * Time series and breakdowns for the dashboard. Every query is scoped by project, takes its
 * window in UTC days ending today, and fills empty days so charts keep their x axis.
 *
 * Sources: builds and submissions come from nitro-ship reports; launches, sessions and OTA
 * events from nitro-observe on devices. Device detail is kept `retention.detailDays` (14) days,
 * daily counts 90 days.
 */

function fill<T extends { day: string }>(days: string[], rows: T[], empty: (day: string) => T): T[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return days.map((day) => byDay.get(day) ?? empty(day));
}

/** Launches (`session_started`) and failed launches (`launch_failed`) per device-reported UTC day. */
export async function launchTrend(
  db: D1Database,
  projectId: string,
  options: { days?: number; platform?: string; now?: number } = {},
): Promise<LaunchDay[]> {
  const range = dayRange(options.days ?? 30, options.now);
  const { results } = await db
    .prepare(
      `SELECT m.day,
         SUM(CASE WHEN m.type = 'session_started' THEN m.count ELSE 0 END) AS launches,
         SUM(CASE WHEN m.type = 'launch_failed' THEN m.count ELSE 0 END) AS failures
       FROM daily_metrics m JOIN apps a ON a.id = m.app_id
       WHERE a.project_id = ?1 AND m.day >= ?2 AND m.day <= ?3 AND (?4 IS NULL OR a.platform = ?4)
       GROUP BY m.day`,
    )
    .bind(projectId, range[0], range.at(-1), options.platform ?? null)
    .all<LaunchDay>();
  return fill(range, results, (day) => ({ day, launches: 0, failures: 0 }));
}

export type BuildDay = {
  day: string;
  succeeded: number;
  failed: number;
  other: number;
};

/** Build attempts per UTC day by outcome, and every attempt of the window with its time and size. */
export async function buildTrend(
  db: D1Database,
  projectId: string,
  options: { days?: number; platform?: string; now?: number } = {},
): Promise<{ days: BuildDay[]; runs: BuildRun[] }> {
  const range = dayRange(options.days ?? 30, options.now);
  const since = windowStart(options.days ?? 30, options.now);
  const platform = options.platform ?? null;
  const { results } = await db
    .prepare(
      `SELECT b.id, a.platform, b.profile, b.status, b.version, b.build_number, b.started_at, b.finished_at,
         CASE WHEN b.finished_at IS NULL THEN NULL
           ELSE CAST(round((julianday(b.finished_at) - julianday(b.started_at)) * 86400) AS INTEGER) END AS seconds,
         b.artifact_kind, b.artifact_size
       FROM builds b JOIN apps a ON a.id = b.app_id
       WHERE a.project_id = ?1 AND b.started_at >= ?2 AND (?3 IS NULL OR a.platform = ?3)
       ORDER BY b.started_at`,
    )
    .bind(projectId, since, platform)
    .all<BuildRun>();
  const perDay = new Map<string, BuildDay>();
  for (const run of results) {
    const day = run.started_at.slice(0, 10);
    const row = perDay.get(day) ?? { day, succeeded: 0, failed: 0, other: 0 };
    if (run.status === "succeeded") row.succeeded += 1;
    else if (run.status === "failed") row.failed += 1;
    else row.other += 1;
    perDay.set(day, row);
  }
  return { days: fill(range, [...perDay.values()], (day) => ({ day, succeeded: 0, failed: 0, other: 0 })), runs: results };
}

/**
 * Builds that a store made available to testers (TestFlight, a Play testing track) inside the
 * window, with the commit time nitro-ship reported. The first confirmation counts.
 */
export async function leadTimes(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<LeadTime[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id AS build_id, a.platform, b.version, b.build_number, s.store, s.track, b.git_committed_at AS committed_at,
         b.started_at, MIN(coalesce(s.finished_at, s.updated_at)) AS testers_at
       FROM submissions s JOIN builds b ON b.id = s.build_id JOIN apps a ON a.id = b.app_id
       WHERE a.project_id = ?1 AND s.status = 'available_to_testers'
       GROUP BY b.id
       HAVING testers_at >= ?2
       ORDER BY testers_at DESC`,
    )
    .bind(projectId, windowStart(options.days ?? 30, options.now))
    .all<LeadTime>();
  return results;
}

/**
 * Adoption curves: for each update, how many eligible installs had confirmed it (`ota_ready`)
 * by the end of each day of the detail window. An install counts once, from its first confirmation.
 */
export async function adoptionCurves(db: D1Database, updates: UpdateRow[], now = Date.now()): Promise<AdoptionCurve[]> {
  if (updates.length === 0) return [];
  const range = dayRange(retention.detailDays, now);
  const since = windowStart(retention.detailDays, now);
  const keys = JSON.stringify(
    updates.map((update) => ({
      appId: update.app_id,
      updateId: update.id,
      channel: update.channel,
      fingerprint: update.runtime_fingerprint,
    })),
  );
  const [firsts, populations] = await db.batch([
    db
      .prepare(
        `SELECT update_key, substr(first_ready, 1, 10) AS day, COUNT(*) AS installs FROM (
           SELECT e.update_key, e.install_hash, MIN(e.occurred_at) AS first_ready
           FROM events e JOIN json_each(?1) j ON e.app_id = json_extract(j.value, '$.appId')
             AND e.update_key = json_extract(j.value, '$.updateId')
           WHERE e.type = 'ota_ready'
           GROUP BY e.update_key, e.install_hash)
         GROUP BY update_key, day`,
      )
      .bind(keys),
    db
      .prepare(
        `SELECT s.app_id, s.channel, s.runtime_fingerprint, COUNT(DISTINCT s.install_hash) AS installs FROM app_sessions s
         WHERE s.started_at >= ?2 AND EXISTS (
           SELECT 1 FROM json_each(?1) j WHERE json_extract(j.value, '$.appId') = s.app_id
             AND json_extract(j.value, '$.channel') = s.channel
             AND json_extract(j.value, '$.fingerprint') = s.runtime_fingerprint)
         GROUP BY s.app_id, s.channel, s.runtime_fingerprint`,
      )
      .bind(keys, since),
  ]);
  const firstRows = (firsts?.results ?? []) as { update_key: string; day: string; installs: number }[];
  const populationRows = (populations?.results ?? []) as {
    app_id: string;
    channel: string;
    runtime_fingerprint: string;
    installs: number;
  }[];
  return updates.map((update) => {
    let total = firstRows
      .filter((row) => row.update_key === update.id && row.day < range[0]!)
      .reduce((sum, row) => sum + row.installs, 0);
    const points = range.map((day) => {
      total += firstRows.find((row) => row.update_key === update.id && row.day === day)?.installs ?? 0;
      return { day, confirmed: total };
    });
    const population =
      populationRows.find(
        (row) =>
          row.app_id === update.app_id &&
          row.channel === update.channel &&
          row.runtime_fingerprint === update.runtime_fingerprint,
      )?.installs ?? 0;
    return {
      updateId: update.id,
      sequence: update.sequence,
      platform: update.platform,
      channel: update.channel,
      rollout: update.rollout,
      createdAt: update.created_at,
      // An install that confirmed but has no session in the window still counts as eligible.
      population: Math.max(population, total),
      points,
    };
  });
}

/** An install across the apps of a project: install hashes are only unique inside one app. */
const installKey = (alias: string) => `${alias}.app_id || ':' || ${alias}.install_hash`;

/** The eight most frequent failure events grouped by type and reason inside the window. */
export async function failureReasons(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<FailureReason[]> {
  const { results } = await db
    .prepare(
      `SELECT e.type,
         coalesce(e.detail, CASE e.type WHEN 'launch_failed' THEN 'launch-failed' ELSE 'other' END) AS detail,
         COUNT(*) AS events, COUNT(DISTINCT ${installKey("e")}) AS installs
       FROM events e JOIN apps a ON a.id = e.app_id
       WHERE a.project_id = ?1 AND e.occurred_at >= ?2
         AND e.type IN ('launch_failed', 'ota_rolled_back', 'ota_rejected', 'launch_fallback')
       GROUP BY e.type, detail ORDER BY events DESC, e.type, detail LIMIT 8`,
    )
    .bind(projectId, windowStart(options.days ?? retention.detailDays, options.now))
    .all<FailureReason>();
  return results;
}

/** Rollbacks inside the window, over every reason: an install that rolled back twice counts once. */
export async function rollbackTotals(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<RollbackTotals> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS events, COUNT(DISTINCT ${installKey("e")}) AS installs
       FROM events e JOIN apps a ON a.id = e.app_id
       WHERE a.project_id = ?1 AND e.occurred_at >= ?2 AND e.type = 'ota_rolled_back'`,
    )
    .bind(projectId, windowStart(options.days ?? retention.detailDays, options.now))
    .first<RollbackTotals>();
  return { events: row?.events ?? 0, installs: row?.installs ?? 0 };
}

/**
 * Launch health of the project and per app version: sessions and installs inside the window, and
 * how many of them had a failed launch. Crash-free rates, which also count crashes after the first
 * screen, come from `crashFree` in `crashes.ts`.
 */
export async function launchHealth(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<LaunchHealth> {
  const sessions = `WITH s AS (
      SELECT a.platform, coalesce(s.app_version, '?') AS app_version, coalesce(s.build_number, '?') AS build_number,
        ${installKey("s")} AS install,
        EXISTS (SELECT 1 FROM events e WHERE e.app_id = s.app_id AND e.session_id = s.id AND e.type = 'launch_failed') AS failed
      FROM app_sessions s JOIN apps a ON a.id = s.app_id
      WHERE a.project_id = ?1 AND s.started_at >= ?2)`;
  const counts = `COUNT(*) AS sessions, coalesce(SUM(failed), 0) AS failed_sessions, COUNT(DISTINCT install) AS installs,
      COUNT(DISTINCT CASE WHEN failed THEN install END) AS failed_installs`;
  const since = windowStart(options.days ?? 7, options.now);
  const [totals, versions] = await db.batch([
    db.prepare(`${sessions} SELECT ${counts} FROM s`).bind(projectId, since),
    db
      .prepare(
        `${sessions} SELECT platform, app_version, build_number, ${counts}
         FROM s GROUP BY platform, app_version, build_number
         ORDER BY sessions DESC, platform, app_version DESC`,
      )
      .bind(projectId, since),
  ]);
  const total = (totals?.results?.[0] ?? {}) as Partial<HealthCounts>;
  return {
    totals: {
      sessions: total.sessions ?? 0,
      failed_sessions: total.failed_sessions ?? 0,
      installs: total.installs ?? 0,
      failed_installs: total.failed_installs ?? 0,
    },
    versions: (versions?.results ?? []) as VersionHealth[],
  };
}

/**
 * Active devices: installs whose newest session started inside the window, by the app version,
 * runtime fingerprint and OS version of that session.
 */
export async function activeDevices(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<DeviceBreakdown> {
  const since = windowStart(options.days ?? 7, options.now);
  const grouped = (column: string) =>
    db
      .prepare(
        `SELECT a.platform, coalesce(${column}, '?') AS value, COUNT(*) AS installs
         FROM installations i JOIN apps a ON a.id = i.app_id
         WHERE a.project_id = ?1 AND coalesce(i.last_session_at, i.last_seen_at) >= ?2
         GROUP BY a.platform, value ORDER BY installs DESC, a.platform, value DESC`,
      )
      .bind(projectId, since);
  const [versions, runtimes, systems] = await db.batch([
    grouped(`i.app_version || ' (' || coalesce(i.build_number, '?') || ')'`),
    grouped("i.runtime_fingerprint"),
    grouped("i.os_version"),
  ]);
  type Row = { platform: string; value: string; installs: number };
  const byVersion = (versions?.results ?? []) as Row[];
  return {
    total: byVersion.reduce((sum, row) => sum + row.installs, 0),
    byVersion,
    byRuntime: (runtimes?.results ?? []) as Row[],
    byOs: (systems?.results ?? []) as Row[],
  };
}
