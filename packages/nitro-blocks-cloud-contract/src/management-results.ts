import type { CrashKind, SymbolicatedFrame } from "./crashes.ts";
import type {
  CloudApp,
  CloudPrivacy,
  CloudProject,
  CloudToken,
  CreatedToken,
  ManagementOperation,
  OtaSettings,
} from "./management.ts";

/** Read models returned by the management API and rendered by the dashboard. */
export interface BuildRow {
  id: string;
  app_id: string;
  platform: "ios" | "android";
  bundle_id: string;
  profile: string;
  distribution: string;
  status: string;
  version: string | null;
  build_number: string | null;
  git_commit: string | null;
  git_branch: string | null;
  git_dirty: number | null;
  runtime_fingerprint: string | null;
  embedded_sha256: string | null;
  embedded_size: number | null;
  artifact_kind: string | null;
  artifact_name: string | null;
  artifact_sha256: string | null;
  artifact_size: number | null;
  phases: string;
  error_code: string | null;
  error_message: string | null;
  log_summary: string | null;
  tool_version: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface SubmissionRow {
  id: string;
  build_id: string;
  platform: "ios" | "android";
  version: string | null;
  build_number: string | null;
  store: string;
  track: string | null;
  status: string;
  attempt: number;
  store_url: string | null;
  message: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface UpdateRow {
  id: string;
  app_id: string;
  platform: "ios" | "android";
  bundle_id: string;
  channel: string;
  sequence: number;
  rollout: number;
  runtime_fingerprint: string;
  bundle_sha256: string | null;
  bundle_size: number | null;
  key_id: string | null;
  rollback_to: string | null;
  target_build_id: string | null;
  created_at: string;
  expires_at: string | null;
  source: string;
}

export interface Funnel {
  offered: number;
  staged: number;
  executed: number;
  confirmed: number;
  rejected: number;
  rolledBack: number;
  launchFailed: number;
  sessions: number;
  /** Launch attempts (events, not installs) for the bootstrap success rate. */
  executedAttempts: number;
  confirmedAttempts: number;
}

export interface FailureRow {
  event_id: string;
  type: string;
  detail: string | null;
  update_key: string;
  attempt: number | null;
  occurred_at: string;
  received_at: string;
  session_id: string;
  platform: string;
  bundle_id: string;
  session_bundle: string | null;
  session_update: string | null;
  app_version: string | null;
  build_number: string | null;
}

export interface SessionRow {
  id: string;
  platform: string;
  bundle_id: string;
  install: string;
  started_at: string;
  received_at: string;
  bundle_source: string;
  update_id: string | null;
  channel: string | null;
  app_version: string | null;
  build_number: string | null;
  os_version: string | null;
  confirmed: number;
  failed: number;
}

export interface CrashFreeCounts {
  sessions: number;
  crashed_sessions: number;
  users: number;
  crashed_users: number;
}

export interface CrashFreeVersion extends CrashFreeCounts {
  platform: "ios" | "android";
  app_version: string;
  build_number: string;
}

export interface CrashFreeUpdate extends CrashFreeCounts {
  platform: "ios" | "android";
  /** The update id, or `embedded` / `unknown` for sessions that ran no OTA update. */
  update_key: string;
  channel: string | null;
  sequence: number | null;
}

export interface CrashFree {
  since: string;
  totals: CrashFreeCounts & { crashes: number; fatal_crashes: number };
  versions: CrashFreeVersion[];
  updates: CrashFreeUpdate[];
}

export interface CrashGroupRow {
  app_id: string;
  platform: "ios" | "android";
  bundle_id: string;
  id: string;
  kind: CrashKind;
  fatal: number;
  exception_type: string | null;
  culprit: string | null;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  /** Crashes and distinct installs inside the window. */
  events: number;
  users: number;
  message: string | null;
}

export interface CrashBreakdownRow {
  platform: string;
  value: string;
  events: number;
  users: number;
}

export interface CrashBreakdowns {
  models: CrashBreakdownRow[];
  os: CrashBreakdownRow[];
  /** Crash events by their own kind; a group's kind is only that of its latest or fatal crash. */
  kinds: CrashBreakdownRow[];
}

export interface CrashRow {
  event_id: string;
  session_id: string;
  install: string;
  kind: CrashKind;
  fatal: number;
  attributed: number;
  occurred_at: string;
  received_at: string;
  app_version: string | null;
  build_number: string | null;
  update_key: string;
  bundle_source: string;
  update_id: string | null;
  bundle_sha256: string | null;
  os_version: string | null;
  device_model: string | null;
  exception_type: string | null;
  exception_code: string | null;
  signal: string | null;
  message: string | null;
  symbolicated: number;
}

export interface CrashReleaseRow {
  app_version: string;
  build_number: string;
  update_key: string;
  channel: string | null;
  sequence: number | null;
  events: number;
  users: number;
}

export type LaunchDay = {
  day: string;
  launches: number;
  failures: number;
};

export interface AdoptionCurve {
  updateId: string;
  sequence: number;
  platform: string;
  channel: string;
  rollout: number;
  createdAt: string;
  /**
   * Eligible installs: launched on this app, channel and runtime fingerprint in the detail window.
   * Installs on another fingerprint can never receive the update and are not counted.
   */
  population: number;
  /** Cumulative installs that confirmed the update by the end of each UTC day. */
  points: { day: string; confirmed: number }[];
}

export interface FailureReason {
  type: string;
  detail: string;
  events: number;
  installs: number;
}

export interface RollbackTotals {
  events: number;
  /** Installs with at least one rollback, whatever its reason. */
  installs: number;
}

export interface HealthCounts {
  sessions: number;
  /** Sessions with a `launch_failed` event: the bundle did not evaluate or mount. */
  failed_sessions: number;
  installs: number;
  /** Installs with at least one failed session in the window. */
  failed_installs: number;
}

export interface VersionHealth extends HealthCounts {
  platform: "ios" | "android";
  app_version: string;
  build_number: string;
}

export interface LaunchHealth {
  /**
   * Project totals. An install that ran two versions in the window is one install here, while it
   * shows up in the row of each version it ran.
   */
  totals: HealthCounts;
  versions: VersionHealth[];
}

export interface DeviceBreakdown {
  total: number;
  byVersion: { platform: string; value: string; installs: number }[];
  byRuntime: { platform: string; value: string; installs: number }[];
  byOs: { platform: string; value: string; installs: number }[];
}

export interface BuildDetail {
  build: BuildRow;
  runtime: Record<string, string | number | null> | null;
  artifacts: {
    id: string;
    kind: string;
    file_name: string;
    size: number;
    sha256: string;
    status: string;
    created_at: string;
    expires_at: string;
  }[];
  submissions: SubmissionRow[];
  sameFingerprint: {
    id: string;
    version: string | null;
    build_number: string | null;
    status: string;
    started_at: string;
  }[];
}

export interface ChannelHistory {
  updates: UpdateRow[];
  states: {
    app_id: string;
    platform: string;
    bundle_id: string;
    channel: string;
    sequence: number;
    etag: string | null;
    synced_at: string;
    error: string | null;
  }[];
  actions: {
    id: string;
    app_id: string;
    channel: string;
    update_id: string | null;
    action: string;
    rollout: number | null;
    actor: string;
    result: string;
    created_at: string;
  }[];
  funnels: Record<string, Funnel>;
}

export interface UpdateDetail {
  update: UpdateRow;
  funnel: Funnel;
  adoption: { active: number; running: number; embedded: number; unknown: number; since: string };
  failures: { type: string; detail: string | null; events: number; installs: number }[];
  curve: AdoptionCurve | null;
  now: number;
}

export interface HealthReport {
  failures: FailureRow[];
  sessions: SessionRow[];
  launches: LaunchDay[];
  reasons: FailureReason[];
  rollbacks: RollbackTotals;
  health: Record<7 | 14, LaunchHealth>;
  devices: Record<7 | 14, DeviceBreakdown>;
  now: number;
}

export interface CrashOverview {
  free: CrashFree;
  groups: CrashGroupRow[];
  breakdowns: CrashBreakdowns;
  now: number;
}

export interface CrashDetail {
  group: Omit<CrashGroupRow, "events" | "users" | "message">;
  since: string;
  events: number;
  users: number;
  latest: (Omit<CrashRow, "frames"> & { frames: SymbolicatedFrame[] }) | null;
  daily: { day: string; events: number; users: number }[];
  releases: CrashReleaseRow[];
  recent: CrashRow[];
  models: CrashBreakdownRow[];
  os: CrashBreakdownRow[];
  now: number;
}

export interface SyncResult {
  appId: string;
  channel: string;
  sequence?: number;
  added: number;
  error?: string;
}

interface ManagementResults {
  projects_list: CloudProject[];
  projects_create: CloudProject;
  projects_rename: CloudProject;
  apps_list: CloudApp[];
  apps_register: CloudApp;
  apps_ingest_key: { ingestKey: string };
  ota_server_get: OtaSettings;
  ota_server_set: OtaSettings;
  ota_sync: SyncResult[];
  tokens_list: CloudToken[];
  tokens_create: CreatedToken;
  tokens_revoke: { ok: true };
  builds_list: BuildRow[];
  build_get: BuildDetail;
  submissions_list: SubmissionRow[];
  updates_list: ChannelHistory;
  update_get: UpdateDetail;
  health_get: HealthReport;
  crashes_list: CrashOverview;
  crash_get: CrashDetail;
  privacy_get: CloudPrivacy;
}

export type ManagementResult<K extends ManagementOperation> = ManagementResults[K];
