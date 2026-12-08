/**
 * Prints SQL that fills the LOCAL D1 database with a realistic demo project, so every dashboard
 * page and chart has something to show. Used by `pnpm db:seed:local`, which applies it with
 * `wrangler d1 execute --local`. Never point it at a remote database.
 *
 * The data is deterministic (seeded PRNG) and relative to the current time. Running it again
 * replaces the demo project and keeps everything else.
 */

export {};

const DAY = 86_400_000;
const now = Date.now();
const projectId = "prj_demolumennotes01";
const emptyProjectId = "prj_demoatlasfield01";
const iosApp = "app_demolumenios0001";
const androidApp = "app_demolumenand0001";

let seed = 0x5eed_c10d;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const between = (min: number, max: number) => min + random() * (max - min);
const chance = (probability: number) => random() < probability;
const hex = (length: number) => Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join("");
const iso = (ms: number) => new Date(ms).toISOString();

/** UUIDv7 layout: 48-bit millisecond timestamp, version 7, variant 10. */
function uuidV7(ms: number): string {
  const time = Math.floor(ms).toString(16).padStart(12, "0");
  const variant = ((8 + Math.floor(random() * 4)) as number).toString(16);
  return `${time.slice(0, 8)}-${time.slice(8, 12)}-7${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

function sql(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

const out: string[] = [];
function insert(table: string, rows: Record<string, unknown>[], chunk = 60) {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]!);
  for (let index = 0; index < rows.length; index += chunk) {
    const values = rows
      .slice(index, index + chunk)
      .map((row) => `(${columns.map((column) => sql(row[column])).join(", ")})`)
      .join(",\n  ");
    out.push(`INSERT INTO ${table} (${columns.join(", ")}) VALUES\n  ${values};`);
  }
}

// ---------------------------------------------------------------------------------------------
// Reset the demo projects (children first; D1 does not cascade without the foreign key pragma).

const demoApps = `(SELECT id FROM apps WHERE project_id IN ('${projectId}', '${emptyProjectId}'))`;
const demoBuilds = `(SELECT id FROM builds WHERE app_id IN ${demoApps})`;
out.push(
  `DELETE FROM artifacts WHERE build_id IN ${demoBuilds};`,
  `DELETE FROM submissions WHERE build_id IN ${demoBuilds};`,
  ...[
    "crashes",
    "crash_groups",
    "source_maps",
    "events",
    "daily_metrics",
    "app_sessions",
    "installations",
    "rollout_actions",
    "channel_states",
    "updates",
    "runtimes",
    "builds",
  ].map(
    (table) => `DELETE FROM ${table} WHERE app_id IN ${demoApps};`,
  ),
  `DELETE FROM api_tokens WHERE project_id IN ('${projectId}', '${emptyProjectId}');`,
  `DELETE FROM apps WHERE project_id IN ('${projectId}', '${emptyProjectId}');`,
  `DELETE FROM projects WHERE id IN ('${projectId}', '${emptyProjectId}');`,
  // The installation's single organization; the developer sign-in reuses the oldest one.
  `INSERT INTO organizations (id, name, created_at) SELECT 'org_demonitrocloud01', 'Nitro Cloud', '2026-01-05T09:00:00.000Z'
   WHERE NOT EXISTS (SELECT 1 FROM organizations);`,
);
const org = `(SELECT id FROM organizations ORDER BY created_at LIMIT 1)`;
out.push(
  `INSERT INTO projects (id, org_id, slug, name, created_at) VALUES
   ('${projectId}', ${org}, 'lumen-notes-demo', 'Lumen Notes', '${iso(now - 120 * DAY)}'),
   ('${emptyProjectId}', ${org}, 'atlas-field-demo', 'Atlas Field', '${iso(now - 2 * DAY)}');`,
);
insert("apps", [
  {
    id: iosApp,
    project_id: projectId,
    platform: "ios",
    bundle_id: "com.lumen.notes",
    ingest_key: "nik_demolumenios000001",
    ota_server: "https://ota.lumen.example",
    ota_channels: '["production","beta"]',
    created_at: iso(now - 120 * DAY),
  },
  {
    id: androidApp,
    project_id: projectId,
    platform: "android",
    bundle_id: "com.lumen.notes",
    ingest_key: "nik_demolumenand000001",
    ota_server: "https://ota.lumen.example",
    ota_channels: '["production","beta"]',
    created_at: iso(now - 120 * DAY),
  },
]);
insert("api_tokens", [
  {
    id: "nct_demotokenrelease1",
    project_id: projectId,
    name: "Release automation",
    token_hash: hex(64),
    prefix: "nct_7f3a",
    scopes: "builds:write updates:write",
    created_by: null,
    created_at: iso(now - 60 * DAY),
    last_used_at: iso(now - 2 * 3_600_000),
    revoked_at: null,
  },
  {
    id: "nct_demotokenmac00001",
    project_id: projectId,
    name: "nitro-ship on Ana's Mac",
    token_hash: hex(64),
    prefix: "nct_c41d",
    scopes: "builds:write",
    created_by: null,
    created_at: iso(now - 90 * DAY),
    last_used_at: iso(now - 40 * DAY),
    revoked_at: iso(now - 30 * DAY),
  },
]);

// ---------------------------------------------------------------------------------------------
// Runtimes and builds: 45 days of nitro-ship attempts on both platforms.

interface Runtime {
  fingerprint: string;
  since: number;
  version: string;
}
const runtimes: Runtime[] = [
  { fingerprint: hex(64), since: now - 45 * DAY, version: "2.3.0" },
  { fingerprint: hex(64), since: now - 24 * DAY, version: "2.4.0" },
  { fingerprint: hex(64), since: now - 9 * DAY, version: "2.5.0" },
];
const runtimeAt = (ms: number) => [...runtimes].reverse().find((runtime) => runtime.since <= ms) ?? runtimes[0]!;
for (const app of [iosApp, androidApp]) {
  insert(
    "runtimes",
    runtimes.map((runtime, index) => ({
      app_id: app,
      fingerprint: runtime.fingerprint,
      framework_id: hex(40),
      hbc_version: 96,
      descriptor_source: "descriptor",
      hermes_revision: `rn-0.8${index}`,
      sdk_version: `0.${3 + index}.0`,
      layout_provider: "yoga",
      first_seen_at: iso(runtime.since),
    })),
  );
}

const failures: Record<"ios" | "android", [string, string][]> = {
  ios: [
    ["SIGNING_IDENTITY_MISSING", "No signing certificate matching the provisioning profile was found in the keychain."],
    ["XCODEBUILD_FAILED", "xcodebuild exited with code 65 while compiling NitroHost.swift."],
  ],
  android: [
    ["GRADLE_FAILED", "Gradle task :app:bundleRelease failed: Java heap space."],
    ["KEYSTORE_UNREADABLE", "The upload keystore could not be opened with the configured alias."],
  ],
};

interface SeedBuild {
  id: string;
  app: string;
  platform: "ios" | "android";
  status: string;
  version: string;
  buildNumber: number;
  started: number;
  finished: number | null;
  profile: string;
  distribution: string;
}
const builds: SeedBuild[] = [];
const buildRows: Record<string, unknown>[] = [];
let buildNumber = { ios: 412, android: 388 };
for (let day = 44; day >= 0; day -= 1) {
  for (const platform of ["ios", "android"] as const) {
    const weekday = new Date(now - day * DAY).getUTCDay();
    const count = weekday === 0 || weekday === 6 ? (chance(0.4) ? 1 : 0) : 1 + Math.floor(random() * 3);
    for (let index = 0; index < count; index += 1) {
      const started = now - day * DAY - between(0.5, 9) * 3_600_000 - index * 2 * 3_600_000;
      if (started > now - 10 * 60_000) continue;
      const runtime = runtimeAt(started);
      const profile = chance(0.6) ? "production" : chance(0.5) ? "preview" : "development";
      const failed = chance(day < 6 ? 0.12 : 0.17);
      const status = failed ? "failed" : chance(0.02) ? "canceled" : "succeeded";
      // Build times improve after the cache change three weeks ago.
      const base = platform === "ios" ? (day > 21 ? 13.5 : 10.5) : day > 21 ? 9.5 : 7.2;
      const minutes = failed ? between(1.5, base * 0.7) : base + between(-1.6, 2.4);
      const finished = started + minutes * 60_000;
      buildNumber = { ...buildNumber, [platform]: buildNumber[platform] + 1 };
      const id = uuidV7(started);
      const app = platform === "ios" ? iosApp : androidApp;
      const artifactBase = platform === "ios" ? 41.2 : 27.8;
      const growth = (44 - day) * (platform === "ios" ? 0.06 : 0.045);
      const artifactSize = status === "succeeded" ? Math.round((artifactBase + growth + between(-0.15, 0.15)) * 1024 * 1024) : null;
      const embeddedSize = status === "succeeded" ? Math.round((2.05 + (44 - day) * 0.004 + between(-0.01, 0.01)) * 1024 * 1024) : null;
      const [errorCode, errorMessage] = failed ? pick(failures[platform]) : [null, null];
      const phaseNames = ["prepare", "version", "build", "inspect", "upload-artifact"] as const;
      const failedAt = failed ? Math.min(2, Math.floor(random() * 3)) : -1;
      let cursor = started;
      const phases = phaseNames
        .slice(0, failed ? failedAt + 1 : phaseNames.length)
        .map((name, phaseIndex) => {
          const share = name === "build" ? 0.78 : name === "upload-artifact" ? 0.1 : 0.04;
          const end = phaseIndex === phaseNames.length - 1 || phaseIndex === failedAt ? finished : cursor + (finished - started) * share;
          const phase = {
            name,
            status: phaseIndex === failedAt ? "failed" : "succeeded",
            startedAt: iso(cursor),
            finishedAt: iso(end),
          };
          cursor = end;
          return phase;
        });
      const running = day === 0 && index === 0 && platform === "ios";
      const build: SeedBuild = {
        id,
        app,
        platform,
        status: running ? "running" : status,
        version: runtime.version,
        buildNumber: buildNumber[platform],
        started,
        finished: running ? null : finished,
        profile,
        distribution: profile === "development" ? "internal" : "store",
      };
      builds.push(build);
      buildRows.push({
        id,
        app_id: app,
        profile,
        distribution: build.distribution,
        status: build.status,
        version: runtime.version,
        build_number: String(build.buildNumber),
        git_commit: hex(40),
        git_branch: profile === "production" ? "main" : pick(["main", "feat/offline-sync", "fix/editor-cursor", "feat/share-sheet"]),
        git_dirty: chance(0.08) ? 1 : 0,
        // The commit lands 30 to 180 minutes before the build starts.
        git_committed_at: iso(started - (30 + ((Number(build.buildNumber) * 37) % 150)) * 60_000),
        runtime_fingerprint: failed && failedAt < 2 ? null : runtime.fingerprint,
        embedded_sha256: embeddedSize ? hex(64) : null,
        embedded_size: embeddedSize,
        artifact_kind: artifactSize ? (platform === "ios" ? "ipa" : "aab") : null,
        artifact_name: artifactSize ? `LumenNotes-${runtime.version}-${build.buildNumber}.${platform === "ios" ? "ipa" : "aab"}` : null,
        artifact_sha256: artifactSize ? hex(64) : null,
        artifact_size: artifactSize,
        phases: JSON.stringify(running ? [{ name: "prepare", status: "succeeded", startedAt: iso(started), finishedAt: iso(started + 30_000) }, { name: "build", status: "running", startedAt: iso(started + 30_000) }] : phases),
        error_code: running ? null : errorCode,
        error_message: running ? null : errorMessage,
        log_summary: failed && !running
          ? `› nitro-ship build --platform ${platform} --profile ${profile}\n› Resolving runtime descriptor… ok\n› ${platform === "ios" ? "xcodebuild archive -scheme LumenNotes" : "./gradlew :app:bundleRelease"}\n  …\n✖ ${errorMessage}\n› Build failed after ${minutes.toFixed(1)} min`
          : `› nitro-ship build --platform ${platform} --profile ${profile}\n› Resolving runtime descriptor… ok\n› Bundling JavaScript (Hermes bytecode 96)… 2.1 MB\n› ${platform === "ios" ? "Archiving with xcodebuild" : "Running :app:bundleRelease"}… ok\n› Inspecting artifact… fingerprint ${runtime.fingerprint.slice(0, 12)}\n✔ Build finished in ${minutes.toFixed(1)} min`,
        tool_version: "0.4.2",
        started_at: iso(started),
        finished_at: running ? null : iso(finished),
        updated_at: iso(running ? now : finished),
      });
    }
  }
}
insert("builds", buildRows, 20);

// Store submissions for successful store builds.
const submissionRows: Record<string, unknown>[] = [];
const storeBuilds = builds.filter((build) => build.status === "succeeded" && build.profile === "production");
storeBuilds.forEach((build, index) => {
  if (index % 2 === 1 && index < storeBuilds.length - 3) return;
  // The newest store build of each platform is still with the store.
  const newest = storeBuilds.filter((other) => other.platform === build.platform).at(-1) === build;
  const status =
    newest
      ? build.platform === "ios"
        ? "processing"
        : "uploaded"
      : chance(0.08)
        ? "failed"
        : "available_to_testers";
  const ios = build.platform === "ios";
  submissionRows.push({
    id: uuidV7(build.finished! + 60_000),
    build_id: build.id,
    store: ios ? "app-store-connect" : "google-play",
    track: ios ? "TestFlight" : pick(["internal", "beta"]),
    status,
    attempt: status === "failed" ? 1 : chance(0.1) ? 2 : 1,
    store_url: ios
      ? `https://appstoreconnect.apple.com/apps/6450012345/testflight/ios/${build.id}`
      : "https://play.google.com/console/developers/app/tracks/internal-testing",
    message: status === "failed" ? (ios ? "ITMS-90189: Redundant binary upload." : "APK specifies a version code that has already been used.") : null,
    started_at: iso(build.finished! + 60_000),
    finished_at: status === "processing" || status === "uploaded" ? null : iso(build.finished! + between(8, 40) * 60_000),
    updated_at: iso(build.finished! + 60_000),
  });
});
insert("submissions", submissionRows, 50);

// ---------------------------------------------------------------------------------------------
// OTA updates, channel state and rollout history.

interface SeedUpdate {
  id: string;
  app: string;
  platform: "ios" | "android";
  channel: string;
  sequence: number;
  rollout: number;
  created: number;
  runtime: Runtime;
  /** Probability that a launch of this update fails to confirm and rolls back. */
  failure: number;
  rollbackTo?: string;
}
const updates: SeedUpdate[] = [];
const plan: { platform: "ios" | "android"; channel: string; days: number[]; rollouts: number[]; bad?: number }[] = [
  { platform: "ios", channel: "production", days: [13, 9.5, 6, 2.2], rollouts: [100, 100, 100, 50] },
  { platform: "android", channel: "production", days: [12.5, 8.8, 4.6, 3.1], rollouts: [100, 100, 100, 100], bad: 2 },
  { platform: "ios", channel: "beta", days: [11, 5.5, 1.2], rollouts: [100, 100, 100] },
  { platform: "android", channel: "beta", days: [10.2, 1.4], rollouts: [100, 100] },
];
for (const entry of plan) {
  entry.days.forEach((days, index) => {
    const created = now - days * DAY;
    const bad = entry.bad === index;
    const isRollback = entry.bad !== undefined && index === entry.bad + 1;
    updates.push({
      id: uuidV7(created),
      app: entry.platform === "ios" ? iosApp : androidApp,
      platform: entry.platform,
      channel: entry.channel,
      sequence: index + 1,
      rollout: entry.rollouts[index]!,
      created,
      runtime: runtimeAt(created),
      failure: bad ? 0.22 : entry.channel === "beta" ? 0.03 : 0.012,
      rollbackTo: isRollback ? updates.filter((update) => update.platform === entry.platform && update.channel === entry.channel).at(-2)?.id : undefined,
    });
  });
}
insert(
  "updates",
  updates.map((update) => ({
    id: update.id,
    app_id: update.app,
    channel: update.channel,
    sequence: update.sequence,
    rollout: update.rollout,
    runtime_fingerprint: update.runtime.fingerprint,
    bundle_sha256: update.rollbackTo ? null : hex(64),
    bundle_size: update.rollbackTo ? null : Math.round((2.1 + update.sequence * 0.03) * 1024 * 1024),
    key_id: "lumen-ota-2026",
    rollback_to: update.rollbackTo ?? null,
    target_build_id: builds.filter((build) => build.platform === update.platform && build.status === "succeeded" && build.started < update.created).at(-1)?.id ?? null,
    created_at: iso(update.created),
    expires_at: iso(update.created + 90 * DAY),
    source: "ship",
  })),
);
const channelRows: Record<string, unknown>[] = [];
for (const app of [iosApp, androidApp]) {
  for (const channel of ["production", "beta"]) {
    const latest = updates.filter((update) => update.app === app && update.channel === channel).at(-1);
    channelRows.push({
      app_id: app,
      channel,
      sequence: latest?.sequence ?? 0,
      etag: `"${hex(16)}"`,
      synced_at: iso(now - between(3, 14) * 60_000),
      error: app === androidApp && channel === "beta" ? "OTA server answered 503 Service Unavailable." : null,
    });
  }
}
insert("channel_states", channelRows);
const actionRows: Record<string, unknown>[] = [];
for (const update of updates) {
  actionRows.push({
    id: `ra_${hex(20)}`,
    app_id: update.app,
    channel: update.channel,
    update_id: update.id,
    action: update.rollbackTo ? "rollback" : "publish",
    rollout: update.rollout,
    actor: update.channel === "production" ? "Release automation" : "ana@lumen",
    result: "confirmed",
    created_at: iso(update.created),
  });
  actionRows.push({
    id: `ra_${hex(20)}`,
    app_id: update.app,
    channel: update.channel,
    update_id: update.id,
    action: "observed",
    rollout: update.rollout,
    actor: "ota-sync",
    result: `sequence ${update.sequence}`,
    created_at: iso(update.created + 9 * 60_000),
  });
}
insert("rollout_actions", actionRows);

// ---------------------------------------------------------------------------------------------
// Devices: pseudonymous installs, sessions and events over the 14-day detail window.

interface Device {
  app: string;
  platform: "ios" | "android";
  hash: string;
  channel: string;
  firstDay: number;
  activity: number;
  os: string;
  model: string;
  bucket: number;
  /** Update this install currently runs, or undefined for the embedded bundle. */
  running?: SeedUpdate;
  staged?: SeedUpdate;
  attempts: number;
  quarantined: Set<string>;
}
const devices: Device[] = [];
for (const [app, platform, count] of [
  [iosApp, "ios", 460],
  [androidApp, "android", 340],
] as const) {
  for (let index = 0; index < count; index += 1) {
    devices.push({
      app,
      platform,
      hash: hex(64),
      channel: chance(0.12) ? "beta" : "production",
      // Installs keep arriving: a third of them only showed up in the last week.
      firstDay: chance(0.6) ? 13 : Math.floor(between(0, 13)),
      activity: between(0.35, 0.95),
      os: platform === "ios" ? pick(["18.6", "26.1", "26.1", "26.2", "26.2", "26.2"]) : pick(["14", "15", "15", "16", "16"]),
      model:
        platform === "ios"
          ? pick(["iPhone16,2", "iPhone16,2", "iPhone17,1", "iPhone17,3", "iPhone15,3", "iPhone14,7", "iPad14,5"])
          : pick(["Pixel 7a", "Pixel 7a", "Pixel 8", "Pixel 9 Pro", "SM-S918B", "SM-A546B", "moto g84 5G"]),
      bucket: Math.floor(random() * 100),
      attempts: 0,
      quarantined: new Set(),
    });
  }
}

const sessionRows: Record<string, unknown>[] = [];
const eventRows: Record<string, unknown>[] = [];
// Crash groups: a few recurring problems per platform, with the frames nitro-observe would send.
// JavaScript frames already carry the position resolved from the bundle's source map.
interface CrashTemplate {
  id: string;
  platform: "ios" | "android";
  kind: string;
  fatal: boolean;
  exception: { type: string; signal?: string; code?: string };
  message?: string;
  frames: Record<string, unknown>[];
  culprit: string;
  /** Crashes per launch; `badUpdate` applies to launches of an update that fails to confirm. */
  rate: number;
  badUpdate?: number;
  ota?: boolean;
}
const js = (offset: number, file: string, line: number, name: string) => ({
  type: "js",
  function: "anonymous",
  file: "main.hbc",
  line: 1,
  column: offset,
  source: { file, line, column: 4, name },
});
const crashTemplates: CrashTemplate[] = [
  {
    id: hex(16),
    platform: "ios",
    kind: "js_fatal",
    fatal: true,
    exception: { type: "TypeError" },
    message: "Cannot read property 'amount' of undefined",
    frames: [
      js(48_220, "src/lib/money.ts", 18, "formatTotal"),
      js(47_910, "src/screens/Checkout.tsx", 42, "CheckoutScreen"),
      js(910_400, "node_modules/react/cjs/react.production.js", 4121, "renderWithHooks"),
    ],
    culprit: "formatTotal (src/lib/money.ts:18)",
    rate: 0.0008,
    ota: true,
  },
  {
    id: hex(16),
    platform: "ios",
    kind: "native_crash",
    fatal: true,
    exception: { type: "EXC_BAD_ACCESS", signal: "SIGSEGV", code: "KERN_INVALID_ADDRESS" },
    frames: [
      { type: "native", image: "libobjc.A.dylib", offset: 30_212 },
      { type: "native", image: "NitroUI", offset: 1_482_120, inApp: true },
      { type: "native", image: "UIKitCore", offset: 9_120_334 },
    ],
    culprit: "NitroUI+1482120",
    rate: 0.0012,
  },
  {
    id: hex(16),
    platform: "ios",
    kind: "js_error",
    fatal: false,
    exception: { type: "Error" },
    message: "Sync failed with status 503",
    frames: [js(77_000, "src/sync/queue.ts", 64, "flushQueue"), js(76_210, "src/screens/Settings.tsx", 88, "onToggleSync")],
    culprit: "flushQueue (src/sync/queue.ts:64)",
    rate: 0.006,
  },
  {
    id: hex(16),
    platform: "ios",
    kind: "hang",
    fatal: false,
    exception: { type: "Hang" },
    frames: [
      { type: "native", image: "libsystem_kernel.dylib", offset: 4_120 },
      { type: "native", image: "NitroUI", offset: 402_116, inApp: true },
    ],
    culprit: "NitroUI+402116",
    rate: 0.002,
  },
  {
    id: hex(16),
    platform: "android",
    kind: "js_fatal",
    fatal: true,
    exception: { type: "RangeError" },
    message: "Invalid array length",
    frames: [js(12_044, "src/notes/outline.ts", 131, "flattenOutline"), js(11_800, "src/screens/Note.tsx", 57, "NoteScreen")],
    culprit: "flattenOutline (src/notes/outline.ts:131)",
    rate: 0.0002,
    badUpdate: 0.12,
    ota: true,
  },
  {
    id: hex(16),
    platform: "android",
    kind: "native_crash",
    fatal: true,
    exception: { type: "SIGSEGV", signal: "SIGSEGV", code: "SEGV_MAPERR" },
    frames: [
      { type: "native", image: "libhermes.so", offset: 812_004, symbol: "hermes::vm::JSObject::getNamed_RJS" },
      { type: "native", image: "libnitroui.so", offset: 92_120, inApp: true },
    ],
    culprit: "libnitroui.so+92120",
    rate: 0.0009,
  },
  {
    id: hex(16),
    platform: "android",
    kind: "anr",
    fatal: true,
    exception: { type: "ANR" },
    frames: [
      { type: "jvm", symbol: "android.os.MessageQueue.nativePollOnce", file: "MessageQueue.java" },
      { type: "jvm", symbol: "app.lumen.notes.SyncWorker.awaitLock", file: "SyncWorker.kt", line: 77, inApp: true },
    ],
    culprit: "app.lumen.notes.SyncWorker.awaitLock",
    rate: 0.0006,
  },
  {
    id: hex(16),
    platform: "android",
    kind: "low_memory",
    fatal: false,
    exception: { type: "LowMemory" },
    frames: [],
    culprit: "Low-memory kill",
    rate: 0.002,
  },
];
const crashRows: Record<string, unknown>[] = [];

function event(device: Device, session: string, at: number, type: string, updateKey: string, extra: { attempt?: number; detail?: string } = {}) {
  eventRows.push({
    app_id: device.app,
    event_id: uuidV7(at),
    session_id: session,
    install_hash: device.hash,
    type,
    update_key: updateKey,
    attempt: extra.attempt ?? null,
    detail: extra.detail ?? null,
    occurred_at: iso(at),
    received_at: iso(Math.min(now, at + between(1, 90) * 1000)),
  });
}

// Raw detail covers whole UTC days: today and the 13 days before it. Older days exist only as aggregates.
const today = new Date(now);
const detailStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - 13 * DAY;
const launches: { at: number; device: Device }[] = [];
for (const device of devices) {
  for (let day = device.firstDay; day >= 0; day -= 1) {
    if (!chance(device.activity)) continue;
    const sessions = 1 + Math.floor(random() * 3);
    for (let index = 0; index < sessions; index += 1) {
      const at = now - day * DAY - between(0, 1) * DAY;
      if (at < detailStart || at > now - 60_000) continue;
      launches.push({ at, device });
    }
  }
}
launches.sort((a, b) => a.at - b.at);

for (const { at, device } of launches) {
  const session = uuidV7(at);
  const runtime = runtimeAt(at);
  // A store update moves the install to the newer runtime and its embedded bundle.
  if (device.running && device.running.runtime !== runtime && chance(0.5)) device.running = undefined;
  // A rollback publication is launched like an update; the OTA host serves its target bundle.
  const launched = device.staged ?? device.running;
  const fromStage = Boolean(device.staged);
  device.staged = undefined;
  const source = launched ? "ota" : "embedded";
  sessionRows.push({
    id: session,
    app_id: device.app,
    install_hash: device.hash,
    started_at: iso(at),
    received_at: iso(Math.min(now, at + between(1, 60) * 1000)),
    bundle_source: source,
    update_id: launched?.id ?? null,
    bundle_sha256: launched ? hex(64) : null,
    runtime_fingerprint: launched?.runtime.fingerprint ?? runtime.fingerprint,
    channel: device.channel,
    app_version: (launched?.runtime ?? runtime).version,
    build_number: String(device.platform === "ios" ? 430 + runtimes.indexOf(runtime) * 9 : 401 + runtimes.indexOf(runtime) * 8),
    os_version: device.os,
    device_model: device.model,
  });
  const key = launched?.id ?? "embedded";
  event(device, session, at, "session_started", key);
  const release = sessionRows.at(-1)!;
  for (const template of crashTemplates) {
    if (template.platform !== device.platform || (template.ota && !launched)) continue;
    const rate = launched && launched.failure > 0.1 && template.badUpdate ? template.badUpdate : template.rate;
    if (!chance(rate)) continue;
    const crashedAt = at + between(20_000, 40 * 60_000);
    if (crashedAt > now - 60_000) continue;
    event(device, session, crashedAt, "crash", key);
    crashRows.push({
      app_id: device.app,
      event_id: eventRows.at(-1)!.event_id,
      group_id: template.id,
      session_id: session,
      install_hash: device.hash,
      kind: template.kind,
      fatal: template.fatal ? 1 : 0,
      attributed: 1,
      occurred_at: iso(crashedAt),
      received_at: iso(Math.min(now, crashedAt + between(5, 600) * 60_000)),
      app_version: release.app_version,
      build_number: release.build_number,
      update_key: key,
      bundle_source: source,
      update_id: launched?.id ?? null,
      bundle_sha256: release.bundle_sha256,
      runtime_fingerprint: release.runtime_fingerprint,
      os_version: device.os,
      device_model: device.model,
      exception_type: template.exception.type,
      exception_code: template.exception.code ?? null,
      signal: template.exception.signal ?? null,
      message: template.message ?? null,
      frames: JSON.stringify(template.frames),
      symbolicated: template.frames.some((frame) => frame.type === "js") ? 1 : 0,
    });
  }
  if (launched) {
    event(device, session, at + 200, "ota_executed", launched.id, { attempt: 1 });
    if (fromStage && chance(launched.failure)) {
      event(device, session, at + 2_400, "launch_failed", launched.id, { detail: "launch-failed" });
      event(device, session, at + 2_600, "ota_rolled_back", launched.id, { detail: chance(0.7) ? "launch-failed" : "attempt-limit" });
      device.quarantined.add(launched.id);
      device.running = undefined;
    } else {
      event(device, session, at + between(900, 2_200), "ota_ready", launched.id);
      device.running = launched;
    }
  } else if (chance(0.0015)) {
    event(device, session, at + 1_800, "launch_failed", "embedded", { detail: "launch-failed" });
  }
  // Ask the OTA server for the newest update on this channel and runtime.
  const offer = updates
    .filter(
      (update) =>
        update.app === device.app &&
        update.channel === device.channel &&
        update.runtime === runtime &&
        update.created <= at &&
        device.bucket < update.rollout &&
        !device.quarantined.has(update.id),
    )
    .at(-1);
  if (offer && offer.id !== device.running?.id && chance(0.85)) {
    if (chance(0.006)) {
      event(device, session, at + 4_000, "ota_rejected", offer.id, { detail: pick(["network", "http", "storage"]) });
    } else {
      event(device, session, at + 3_000, "ota_offered", offer.id);
      event(device, session, at + between(5_000, 40_000), "ota_staged", offer.id);
      device.staged = offer;
    }
  }
}
insert("app_sessions", sessionRows, 60);
insert("events", eventRows, 80);
insert("crashes", crashRows, 40);
const groupRows = crashTemplates.flatMap((template) => {
  const rows = crashRows.filter((row) => row.group_id === template.id);
  if (rows.length === 0) return [];
  const times = rows.map((row) => String(row.occurred_at)).sort();
  return [
    {
      app_id: template.platform === "ios" ? iosApp : androidApp,
      id: template.id,
      kind: template.kind,
      fatal: template.fatal ? 1 : 0,
      exception_type: template.exception.type,
      culprit: template.culprit,
      occurrences: rows.length,
      first_seen_at: times[0],
      last_seen_at: times.at(-1),
    },
  ];
});
insert("crash_groups", groupRows);

// Aggregates beyond the 14-day detail window (the trigger fills the recent days).
const aggregates: Record<string, unknown>[] = [];
for (let day = 14; day <= 60; day += 1) {
  const date = iso(now - day * DAY).slice(0, 10);
  for (const [app, scale] of [
    [iosApp, 1],
    [androidApp, 0.72],
  ] as const) {
    const sessions = Math.round((620 - day * 4.2 + between(-60, 60)) * scale);
    aggregates.push({ day: date, app_id: app, update_key: "embedded", type: "session_started", count: sessions });
    aggregates.push({
      day: date,
      app_id: app,
      update_key: "embedded",
      type: "launch_failed",
      count: Math.max(0, Math.round(sessions * between(0.001, day > 35 && day < 40 ? 0.018 : 0.005))),
    });
  }
}
insert("daily_metrics", aggregates);

process.stdout.write(`${out.join("\n")}\n`);
process.stderr.write(
  `Demo data: ${builds.length} builds, ${submissionRows.length} submissions, ${updates.length} updates, ${devices.length} installs, ${sessionRows.length} sessions, ${eventRows.length} events, ${crashRows.length} crashes in ${groupRows.length} groups.\n`,
);
