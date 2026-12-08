import { inWindow } from "./days.ts";

/** Pure aggregations behind the dashboard KPIs, shared by the loaders and the pages. */

/** Nearest-rank percentile (`p` in 0..1) of unsorted values, or null for an empty list. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1]!;
}

export type Platform = "ios" | "android";

export interface BuildRun {
  id: string;
  platform: Platform;
  profile: string;
  status: string;
  version: string | null;
  build_number: string | null;
  started_at: string;
  finished_at: string | null;
  /** Wall-clock seconds from start to finish; null while running. */
  seconds: number | null;
  artifact_kind: string | null;
  artifact_size: number | null;
}

export interface BuildSummary {
  attempts: number;
  succeeded: number;
  failed: number;
  /** Succeeded over succeeded + failed; canceled and running attempts are not outcomes. */
  successRate: number | null;
  /** Build time of successful builds, in seconds. */
  p50: number | null;
  p95: number | null;
  timed: number;
}

/** Outcomes and build time of the attempts that started inside the window. */
export function summarizeBuilds(
  runs: BuildRun[],
  options: { days: number; platform?: Platform; now?: number },
): BuildSummary {
  const now = options.now ?? Date.now();
  const inside = runs.filter(
    (run) => inWindow(run.started_at, options.days, now) && (!options.platform || run.platform === options.platform),
  );
  const succeeded = inside.filter((run) => run.status === "succeeded");
  const failed = inside.filter((run) => run.status === "failed").length;
  const times = succeeded.flatMap((run) => (run.seconds === null ? [] : [run.seconds]));
  return {
    attempts: inside.length,
    succeeded: succeeded.length,
    failed,
    successRate: succeeded.length + failed ? succeeded.length / (succeeded.length + failed) : null,
    p50: percentile(times, 0.5),
    p95: percentile(times, 0.95),
    timed: times.length,
  };
}

export interface LeadTime {
  build_id: string;
  platform: Platform;
  version: string | null;
  build_number: string | null;
  store: string;
  track: string | null;
  committed_at: string | null;
  started_at: string;
  /** When the store confirmed that testers can install the build. */
  testers_at: string;
}

/** Seconds from commit to testers, or null when the build did not report its commit time. */
export function leadSeconds(row: LeadTime): number | null {
  if (!row.committed_at) return null;
  const seconds = (Date.parse(row.testers_at) - Date.parse(row.committed_at)) / 1000;
  return seconds >= 0 ? Math.round(seconds) : null;
}

export interface LeadSummary {
  /** Builds that reached testers inside the window. */
  reached: number;
  /** Of those, builds with a known commit time. */
  measured: number;
  p50: number | null;
  p95: number | null;
}

export function summarizeLeadTimes(
  rows: LeadTime[],
  options: { days: number; platform?: Platform; now?: number },
): LeadSummary {
  const now = options.now ?? Date.now();
  const inside = rows.filter(
    (row) => inWindow(row.testers_at, options.days, now) && (!options.platform || row.platform === options.platform),
  );
  const seconds = inside.flatMap((row) => {
    const value = leadSeconds(row);
    return value === null ? [] : [value];
  });
  return { reached: inside.length, measured: seconds.length, p50: percentile(seconds, 0.5), p95: percentile(seconds, 0.95) };
}

export interface SizeJump {
  id: string;
  previousId: string;
  platform: Platform;
  profile: string;
  version: string | null;
  build_number: string | null;
  started_at: string;
  from: number;
  to: number;
  /** Relative change, for example 0.18 for +18 %. */
  change: number;
}

/** A change of at least this share between consecutive artifacts is flagged. */
export const sizeJumpThreshold = 0.1;

/**
 * Consecutive successful builds of the same platform, profile and artifact kind whose artifact
 * grew or shrank by at least `threshold`, newest first.
 */
export function sizeJumps(runs: BuildRun[], threshold = sizeJumpThreshold): SizeJump[] {
  const previous = new Map<string, BuildRun>();
  const jumps: SizeJump[] = [];
  const sized = runs
    .filter((run) => run.status === "succeeded" && run.artifact_size)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
  for (const run of sized) {
    const key = `${run.platform}|${run.profile}|${run.artifact_kind}`;
    const before = previous.get(key);
    previous.set(key, run);
    if (!before?.artifact_size) continue;
    const change = (run.artifact_size! - before.artifact_size) / before.artifact_size;
    if (Math.abs(change) < threshold) continue;
    jumps.push({
      id: run.id,
      previousId: before.id,
      platform: run.platform,
      profile: run.profile,
      version: run.version,
      build_number: run.build_number,
      started_at: run.started_at,
      from: before.artifact_size,
      to: run.artifact_size!,
      change,
    });
  }
  return jumps.reverse();
}

export interface FunnelCounts {
  offered: number;
  staged: number;
  executed: number;
  confirmed: number;
  rejected: number;
  rolledBack: number;
}

export interface UpdateRates {
  /** Installs that confirmed the update over the installs that ran it. */
  bootstrap: number | null;
  /** Installs that rolled the update back over the installs that ran it. */
  rollback: number | null;
  /** Installs that refused the offered update (bad signature, fingerprint, download) over the installs offered it. */
  failedApply: number | null;
}

export function updateRates(funnel: FunnelCounts): UpdateRates {
  const share = (part: number, whole: number) => (whole > 0 ? Math.min(1, part / whole) : null);
  return {
    bootstrap: share(funnel.confirmed, funnel.executed),
    rollback: share(funnel.rolledBack, funnel.executed),
    failedApply: share(funnel.rejected, funnel.offered),
  };
}
