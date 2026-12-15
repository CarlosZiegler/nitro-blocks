import type { CrashFreeCounts, CrashFreeVersion, CrashFreeUpdate, CrashFree, CrashGroupRow, CrashBreakdownRow, CrashBreakdowns, CrashRow, CrashReleaseRow } from "nitro-blocks-cloud-contract";
import { retention, type CrashKind, type SymbolicatedFrame } from "nitro-blocks-cloud-contract";
import { dayRange, windowStart } from "../lib/days.ts";

/**
 * Crash read models. Every query is scoped by project, and every join to a crash also matches its
 * app: session and group ids are sent by devices and only unique inside one app.
 *
 * Crash-free numbers use the 14-day detail window. A session crashed when an attributed fatal crash
 * (native crash, JavaScript fatal error, ANR) names it. An install crashed when it reported a fatal
 * crash in the window on the same release, attributed or not.
 */

const installKey = (alias: string) => `${alias}.app_id || ':' || ${alias}.install_hash`;

const windowedSessions = `s AS (
    SELECT a.platform, s.app_id, s.install_hash, coalesce(s.app_version, '?') AS app_version,
      coalesce(s.build_number, '?') AS build_number, coalesce(s.update_id, s.bundle_source) AS update_key,
      EXISTS (SELECT 1 FROM crashes c WHERE c.app_id = s.app_id AND c.session_id = s.id AND c.fatal = 1
        AND c.attributed = 1) AS crashed
    FROM app_sessions s JOIN apps a ON a.id = s.app_id
    WHERE a.project_id = ?1 AND s.started_at >= ?2)`;

const fatalInstalls = `u AS (
    SELECT DISTINCT c.app_id, c.install_hash, coalesce(c.app_version, '?') AS app_version,
      coalesce(c.build_number, '?') AS build_number, c.update_key
    FROM crashes c JOIN apps a ON a.id = c.app_id
    WHERE a.project_id = ?1 AND c.fatal = 1 AND c.occurred_at >= ?2)`;

const counts = (match: string) => `COUNT(*) AS sessions, coalesce(SUM(s.crashed), 0) AS crashed_sessions,
    COUNT(DISTINCT ${installKey("s")}) AS users,
    COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM u WHERE u.app_id = s.app_id AND u.install_hash = s.install_hash ${match})
      THEN ${installKey("s")} END) AS crashed_users`;

/** Crash-free sessions and users for the project, per app version and per OTA update. */
export async function crashFree(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<CrashFree> {
  const since = windowStart(options.days ?? retention.detailDays, options.now);
  const head = `WITH ${windowedSessions}, ${fatalInstalls}`;
  const [totals, crashTotals, versions, updates] = await db.batch([
    db.prepare(`${head} SELECT ${counts("")} FROM s`).bind(projectId, since),
    db
      .prepare(
        `SELECT COUNT(*) AS crashes, coalesce(SUM(c.fatal), 0) AS fatal_crashes FROM crashes c JOIN apps a ON a.id = c.app_id
         WHERE a.project_id = ?1 AND c.occurred_at >= ?2`,
      )
      .bind(projectId, since),
    db
      .prepare(
        `${head} SELECT s.platform, s.app_version, s.build_number,
           ${counts("AND u.app_version = s.app_version AND u.build_number = s.build_number")}
         FROM s GROUP BY s.platform, s.app_version, s.build_number
         ORDER BY sessions DESC, s.platform, s.app_version DESC, s.build_number DESC LIMIT 50`,
      )
      .bind(projectId, since),
    db
      .prepare(
        `${head}, g AS (
           SELECT s.platform, s.update_key, ${counts("AND u.update_key = s.update_key")}
           FROM s GROUP BY s.platform, s.update_key)
         SELECT g.*, up.channel, up.sequence FROM g
           LEFT JOIN updates up ON up.id = g.update_key AND up.app_id IN (SELECT id FROM apps WHERE project_id = ?1)
         ORDER BY g.sessions DESC, g.platform, g.update_key LIMIT 50`,
      )
      .bind(projectId, since),
  ]);
  const total = (totals?.results[0] ?? {}) as Partial<CrashFreeCounts>;
  const crashCounts = (crashTotals?.results[0] ?? {}) as { crashes?: number; fatal_crashes?: number };
  return {
    since,
    totals: {
      sessions: total.sessions ?? 0,
      crashed_sessions: total.crashed_sessions ?? 0,
      users: total.users ?? 0,
      crashed_users: total.crashed_users ?? 0,
      crashes: crashCounts.crashes ?? 0,
      fatal_crashes: crashCounts.fatal_crashes ?? 0,
    },
    versions: (versions?.results ?? []) as unknown as CrashFreeVersion[],
    updates: (updates?.results ?? []) as unknown as CrashFreeUpdate[],
  };
}

/** Crash groups seen in the window, most frequent first. */
export async function listCrashGroups(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number; limit?: number } = {},
): Promise<CrashGroupRow[]> {
  const since = windowStart(options.days ?? retention.detailDays, options.now);
  const { results } = await db
    .prepare(
      `SELECT g.app_id, a.platform, a.bundle_id, g.id, g.kind, g.fatal, g.exception_type, g.culprit, g.occurrences,
         g.first_seen_at, g.last_seen_at, w.events, w.users,
         (SELECT m.message FROM crashes m WHERE m.app_id = g.app_id AND m.group_id = g.id
          ORDER BY m.occurred_at DESC LIMIT 1) AS message
       FROM crash_groups g JOIN apps a ON a.id = g.app_id
       JOIN (
         SELECT c.app_id, c.group_id, COUNT(*) AS events, COUNT(DISTINCT c.install_hash) AS users
         FROM crashes c WHERE c.occurred_at >= ?2 AND c.app_id IN (SELECT id FROM apps WHERE project_id = ?1)
         GROUP BY c.app_id, c.group_id
       ) w ON w.app_id = g.app_id AND w.group_id = g.id
       WHERE a.project_id = ?1
       ORDER BY g.fatal DESC, w.events DESC, g.last_seen_at DESC LIMIT ?3`,
    )
    .bind(projectId, since, options.limit ?? 100)
    .all<CrashGroupRow>();
  return results;
}

/** Crashes per platform and `column`; `limit` keeps the most frequent rows, none keeps every row. */
function breakdown(db: D1Database, filter: string, binds: unknown[], column: string, limit?: number) {
  return db
    .prepare(
      `SELECT a.platform, coalesce(${column}, '?') AS value, COUNT(*) AS events, COUNT(DISTINCT ${installKey("c")}) AS users
       FROM crashes c JOIN apps a ON a.id = c.app_id WHERE ${filter}
       GROUP BY a.platform, value ORDER BY events DESC, a.platform, value${limit === undefined ? "" : ` LIMIT ${limit}`}`,
    )
    .bind(...binds);
}

/** Device models and OS versions with the most crashes. */
function deviceBreakdowns(db: D1Database, filter: string, binds: unknown[], limit: number) {
  return [breakdown(db, filter, binds, "c.device_model", limit), breakdown(db, filter, binds, "c.os_version", limit)];
}

/** Device models and OS versions that reported crashes in the window. */
export async function crashBreakdowns(
  db: D1Database,
  projectId: string,
  options: { days?: number; now?: number } = {},
): Promise<CrashBreakdowns> {
  const since = windowStart(options.days ?? retention.detailDays, options.now);
  const filter = `a.project_id = ?1 AND c.occurred_at >= ?2`;
  const binds = [projectId, since];
  // Every (platform, kind) pair: there are few, and a limit would hide the rarest kind.
  const [models, os, kinds] = await db.batch([
    ...deviceBreakdowns(db, filter, binds, 10),
    breakdown(db, filter, binds, "c.kind"),
  ]);
  return {
    models: (models?.results ?? []) as unknown as CrashBreakdownRow[],
    os: (os?.results ?? []) as unknown as CrashBreakdownRow[],
    kinds: (kinds?.results ?? []) as unknown as CrashBreakdownRow[],
  };
}

const crashColumns = `c.event_id, c.session_id, substr(c.install_hash, 1, 8) AS install, c.kind, c.fatal, c.attributed,
  c.occurred_at, c.received_at, c.app_version, c.build_number, c.update_key, c.bundle_source, c.update_id, c.bundle_sha256,
  c.os_version, c.device_model, c.exception_type, c.exception_code, c.signal, c.message, c.symbolicated`;

/** One crash group with its newest occurrence and the breakdowns of the detail window. */
export async function getCrashGroup(db: D1Database, projectId: string, appId: string, groupId: string, now = Date.now()) {
  const group = await db
    .prepare(
      `SELECT g.app_id, a.platform, a.bundle_id, g.id, g.kind, g.fatal, g.exception_type, g.culprit, g.occurrences,
         g.first_seen_at, g.last_seen_at
       FROM crash_groups g JOIN apps a ON a.id = g.app_id WHERE a.project_id = ?1 AND g.app_id = ?2 AND g.id = ?3`,
    )
    .bind(projectId, appId, groupId)
    .first<Omit<CrashGroupRow, "events" | "users" | "message">>();
  if (!group) return null;
  const days = retention.detailDays;
  const since = windowStart(days, now);
  const filter = `c.app_id = ?1 AND c.group_id = ?2 AND c.occurred_at >= ?3 AND a.project_id = ?4`;
  const binds = [appId, groupId, since, projectId];
  const [latest, daily, releases, recent, totals, models, os] = await db.batch([
    db
      .prepare(`SELECT ${crashColumns}, c.frames FROM crashes c WHERE c.app_id = ?1 AND c.group_id = ?2 ORDER BY c.occurred_at DESC LIMIT 1`)
      .bind(appId, groupId),
    db
      .prepare(
        `SELECT substr(c.occurred_at, 1, 10) AS day, COUNT(*) AS events, COUNT(DISTINCT c.install_hash) AS users
         FROM crashes c JOIN apps a ON a.id = c.app_id WHERE ${filter} GROUP BY day ORDER BY day`,
      )
      .bind(...binds),
    db
      .prepare(
        `SELECT coalesce(c.app_version, '?') AS app_version, coalesce(c.build_number, '?') AS build_number, c.update_key,
           up.channel, up.sequence, COUNT(*) AS events, COUNT(DISTINCT c.install_hash) AS users
         FROM crashes c JOIN apps a ON a.id = c.app_id LEFT JOIN updates up ON up.id = c.update_key AND up.app_id = c.app_id
         WHERE ${filter} GROUP BY 1, 2, 3 ORDER BY events DESC LIMIT 20`,
      )
      .bind(...binds),
    db
      .prepare(`SELECT ${crashColumns} FROM crashes c JOIN apps a ON a.id = c.app_id WHERE ${filter} ORDER BY c.occurred_at DESC LIMIT 50`)
      .bind(...binds),
    db
      .prepare(`SELECT COUNT(*) AS events, COUNT(DISTINCT c.install_hash) AS users FROM crashes c JOIN apps a ON a.id = c.app_id WHERE ${filter}`)
      .bind(...binds),
    ...deviceBreakdowns(db, filter, binds, 8),
  ]);
  const latestRow = latest?.results[0] as (CrashRow & { frames: string }) | undefined;
  const perDay = new Map(
    ((daily?.results ?? []) as { day: string; events: number; users: number }[]).map((row) => [row.day, row]),
  );
  const total = (totals?.results[0] ?? {}) as { events?: number; users?: number };
  return {
    group,
    since,
    events: total.events ?? 0,
    users: total.users ?? 0,
    latest: latestRow
      ? { ...latestRow, frames: JSON.parse(latestRow.frames) as SymbolicatedFrame[] }
      : null,
    daily: dayRange(days, now).map((day) => ({ day, events: perDay.get(day)?.events ?? 0, users: perDay.get(day)?.users ?? 0 })),
    releases: (releases?.results ?? []) as unknown as CrashReleaseRow[],
    recent: (recent?.results ?? []) as unknown as CrashRow[],
    models: (models?.results ?? []) as unknown as CrashBreakdownRow[],
    os: (os?.results ?? []) as unknown as CrashBreakdownRow[],
  };
}
