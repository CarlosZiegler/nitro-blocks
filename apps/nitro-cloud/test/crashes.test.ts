import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createApiToken } from "../src/api/auth.ts";
import { applyRetention } from "../src/api/retention.ts";
import { crashBreakdowns, crashFree, getCrashGroup, listCrashGroups } from "../src/data/crashes.ts";
import { crashKind, encodeMappings, maxSourceMapLines, type Segment, uuidv7 } from "nitro-blocks-cloud-contract";
import { cachedSourceMapBytes, forgetSourceMap, maxCachedBytes, sourceMapLookup } from "../src/api/symbolicate.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

let cloud: TestCloud;
let first: Awaited<ReturnType<typeof seedProject>>;
let second: Awaited<ReturnType<typeof seedProject>>;

const iosBundle = "dev.example.crashes";
const otherBundle = "dev.other.crashes";
const embeddedSha = "e".repeat(64);
const otaSha = "a".repeat(64);
const updateId = uuidv7(Date.now() - 86_400_000);
const keys = { first: "nik_crashesfirst00000001", second: "nik_crashessecond0000001" };
const apps = { first: "app_crashesfirst01", second: "app_crashessecond1" };

beforeAll(async () => {
  cloud = await startCloud();
  first = await seedProject(cloud.db, "0000000c01");
  second = await seedProject(cloud.db, "0000000c02");
  const now = new Date().toISOString();
  await cloud.db.batch([
    cloud.db
      .prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at) VALUES (?1, ?2, 'ios', ?3, ?4, ?5)`)
      .bind(apps.first, first.projectId, iosBundle, keys.first, now),
    cloud.db
      .prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at) VALUES (?1, ?2, 'android', ?3, ?4, ?5)`)
      .bind(apps.second, second.projectId, otherBundle, keys.second, now),
    cloud.db
      .prepare(
        `INSERT INTO updates (id, app_id, channel, sequence, rollout, runtime_fingerprint, bundle_sha256, created_at, source)
         VALUES (?1, ?2, 'production', 4, 100, ?3, ?4, ?5, 'ship')`,
      )
      .bind(updateId, apps.first, "c".repeat(64), otaSha, now),
  ]);
}, setupTimeout);
afterAll(() => cloud.dispose());

interface Install {
  installId: string;
  appId: string;
  platform: "ios" | "android";
  key: string;
  version?: string;
  buildNumber?: string;
  runtimeFingerprint?: string;
  model?: string;
}

const installFirst = (version = "1.0.0"): Install => ({
  installId: crypto.randomUUID(),
  appId: iosBundle,
  platform: "ios",
  key: keys.first,
  version,
  model: "iPhone16,2",
});

function envelope(install: Install, events: unknown[], schema: 1 | 2 = 2) {
  return {
    schema,
    sdk: { name: "nitro-observe", version: "0.2.0" },
    app: {
      appId: install.appId,
      platform: install.platform,
      version: install.version ?? "1.0.0",
      buildNumber: install.buildNumber ?? "7",
      ...(install.runtimeFingerprint ? { runtimeFingerprint: install.runtimeFingerprint } : {}),
    },
    device: schema === 2 && install.model ? { osVersion: "26.5", model: install.model } : { osVersion: "26.5" },
    installId: install.installId,
    sentAt: new Date().toISOString(),
    events,
  };
}

function session(sessionId: string, bundle: { source: string; updateId?: string; sha256?: string }, at = Date.now() - 60_000) {
  return { eventId: uuidv7(at), sessionId, type: "session_started", at: new Date(at).toISOString(), bundle };
}

function crash(sessionId: string, report: Record<string, unknown>, at = Date.now() - 30_000, eventId = uuidv7(at)) {
  return { eventId, sessionId, type: "crash", at: new Date(at).toISOString(), crash: report };
}

async function send(install: Install, events: unknown[], schema: 1 | 2 = 2) {
  const response = await cloud.fetch("/v1/ingest/events", {
    method: "POST",
    headers: { "content-type": "application/json", "x-nitro-ingest-key": install.key },
    body: JSON.stringify(envelope(install, events, schema)),
  });
  expect(response.status).toBe(202);
  return (await response.json()) as { accepted: number; duplicates: number; rejected: number };
}

/** A map in the shape `composeSourceMaps` writes: bytecode offsets on line 1. */
function bytecodeMap() {
  const segments: Segment[] = [
    [0, 0, 9, 2, 0],
    [100, 1, 2, 4, 1],
    [200, 2, 40, 0, 2],
  ];
  return {
    version: 3,
    sources: ["src/screens/Checkout.tsx", "src/lib/money.ts", "node_modules/react/cjs/react.production.js"],
    names: ["onPress", "formatTotal", "renderWithHooks"],
    mappings: encodeMappings([segments]),
  };
}

async function uploadMap(sha: string, options: { token?: string; projectId?: string; appId?: string; body?: Record<string, unknown> } = {}) {
  return cloud.fetch(`/v1/projects/${options.projectId ?? first.projectId}/sourcemaps/${sha}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${options.token ?? first.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      schema: 1,
      appId: options.appId ?? iosBundle,
      platform: "ios",
      bundleSha256: sha,
      kind: "hermes-bytecode",
      map: bytecodeMap(),
      ...options.body,
    }),
  });
}

const jsFrames = [
  { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: 120 },
  { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: 20 },
  { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: 210 },
];

describe("ingestion", () => {
  test("schema 1 envelopes still ingest; schema 2 stores the device model", async () => {
    const legacy = installFirst();
    const legacySession = uuidv7();
    expect(await send(legacy, [session(legacySession, { source: "embedded" })], 1)).toMatchObject({ accepted: 1 });
    const modern = installFirst();
    const modernSession = uuidv7();
    expect(await send(modern, [session(modernSession, { source: "embedded" })])).toMatchObject({ accepted: 1 });
    const rows = await cloud.db
      .prepare(`SELECT id, device_model FROM app_sessions WHERE id IN (?1, ?2) ORDER BY id`)
      .bind(legacySession, modernSession)
      .all<{ id: string; device_model: string | null }>();
    expect(Object.fromEntries(rows.results.map((row) => [row.id, row.device_model]))).toEqual({
      [legacySession]: null,
      [modernSession]: "iPhone16,2",
    });
    const install = await cloud.db
      .prepare(`SELECT device_model FROM installations WHERE app_id = ?1 AND last_session_at IS NOT NULL AND device_model IS NOT NULL`)
      .bind(apps.first)
      .first<{ device_model: string }>();
    expect(install?.device_model).toBe("iPhone16,2");
  });

  test("a retried crash is stored once, and crashes with the same top frames share a group", async () => {
    const install = installFirst();
    const sessionId = uuidv7();
    const report = {
      kind: "native_crash",
      exception: { type: "EXC_BAD_ACCESS", signal: "SIGSEGV", code: "KERN_INVALID_ADDRESS" },
      frames: [
        { type: "native", image: "libsystem_kernel.dylib", offset: 4242 },
        { type: "native", image: "NitroUI", offset: 1000, inApp: true },
      ],
      bundle: { source: "embedded" },
    };
    const events = [session(sessionId, { source: "embedded", sha256: embeddedSha }), crash(sessionId, report)];
    expect(await send(install, events)).toMatchObject({ accepted: 2, duplicates: 0 });
    expect(await send(install, events)).toMatchObject({ accepted: 0, duplicates: 2 });
    const later = uuidv7();
    await send(install, [session(later, { source: "embedded" }), crash(later, report)]);
    const groups = await cloud.db
      .prepare(`SELECT id, occurrences, kind, fatal, culprit FROM crash_groups WHERE app_id = ?1 AND exception_type = 'EXC_BAD_ACCESS'`)
      .bind(apps.first)
      .all<{ id: string; occurrences: number; kind: string; fatal: number; culprit: string }>();
    expect(groups.results).toHaveLength(1);
    expect(groups.results[0]).toMatchObject({ occurrences: 2, kind: "native_crash", fatal: 1, culprit: "NitroUI+1000" });
    const stored = await cloud.db
      .prepare(`SELECT session_id, device_model, os_version, update_key, bundle_sha256, attributed FROM crashes WHERE session_id = ?1`)
      .bind(sessionId)
      .first();
    expect(stored).toEqual({
      session_id: sessionId,
      device_model: "iPhone16,2",
      os_version: "26.5",
      update_key: "embedded",
      bundle_sha256: embeddedSha,
      attributed: 1,
    });
    // The event counts in the daily metrics once, under the bundle that crashed.
    const metric = await cloud.db
      .prepare(`SELECT SUM(count) AS count FROM daily_metrics WHERE app_id = ?1 AND type = 'crash' AND update_key = 'embedded'`)
      .bind(apps.first)
      .first<{ count: number }>();
    expect(metric?.count).toBe(2);
  });

  test("a crash attributed through its session counts toward that session's update everywhere", async () => {
    const install = installFirst();
    const sessionId = uuidv7();
    const report = { kind: "native_crash", exception: { type: "EXC_CRASH" }, frames: [], bundle: { source: "unknown" } };
    const event = crash(sessionId, report);
    await send(install, [session(sessionId, { source: "ota", updateId }), event]);
    const stored = await cloud.db
      .prepare(
        `SELECT c.update_key AS crash_key, e.update_key AS event_key FROM crashes c
         JOIN events e ON e.app_id = c.app_id AND e.event_id = c.event_id WHERE c.event_id = ?1`,
      )
      .bind(event.eventId)
      .first();
    expect(stored).toEqual({ crash_key: updateId, event_key: updateId });
    const metric = await cloud.db
      .prepare(`SELECT SUM(count) AS count FROM daily_metrics WHERE app_id = ?1 AND type = 'crash' AND update_key = ?2`)
      .bind(apps.first, updateId)
      .first<{ count: number }>();
    expect(metric?.count).toBeGreaterThanOrEqual(1);
  });

  test("an event id already used by another event type adds no crash", async () => {
    const install = installFirst();
    const sessionId = uuidv7();
    const at = Date.now() - 20_000;
    const eventId = uuidv7(at);
    await send(install, [{ eventId, sessionId, type: "ota_ready", at: new Date(at).toISOString(), updateId }]);
    const report = { kind: "native_crash", exception: { type: "ReusedIdCrash" }, frames: [], bundle: { source: "embedded" } };
    expect(await send(install, [crash(sessionId, report, at, eventId)])).toMatchObject({ accepted: 0, duplicates: 1 });
    const rows = await cloud.db
      .prepare(`SELECT (SELECT COUNT(*) FROM crashes WHERE event_id = ?1) AS crashes,
                       (SELECT COUNT(*) FROM crash_groups WHERE exception_type = 'ReusedIdCrash') AS groups`)
      .bind(eventId)
      .first();
    expect(rows).toEqual({ crashes: 0, groups: 0 });
  });

  test("a group that crashed keeps its fatal kind; kinds are counted per crash", async () => {
    const { projectId } = await seedProject(cloud.db, "0000000c05");
    const appId = "app_crashkinds0001";
    const key = "nik_crashkinds000000001";
    await cloud.db
      .prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at) VALUES (?1, ?2, 'ios', 'dev.kinds', ?3, ?4)`)
      .bind(appId, projectId, key, new Date().toISOString())
      .run();
    const install: Install = { installId: crypto.randomUUID(), appId: "dev.kinds", platform: "ios", key };
    const frames = [{ type: "js", function: "pay", file: "main.hbc", line: 1, column: 7 }];
    const report = (kind: string) => ({ kind, exception: { type: "TypeError" }, frames, bundle: { source: "embedded" } });
    const base = Date.now() - 600_000;
    await send(install, [
      crash(uuidv7(), report("js_fatal"), base),
      crash(uuidv7(), report("js_fatal"), base + 1_000),
      crash(uuidv7(), report("js_error"), base + 2_000),
    ]);
    const group = await cloud.db.prepare(`SELECT kind, fatal, occurrences FROM crash_groups WHERE app_id = ?1`).bind(appId).first();
    expect(group).toEqual({ kind: "js_fatal", fatal: 1, occurrences: 3 });
    const { kinds } = await crashBreakdowns(cloud.db, projectId);
    expect(kinds.map(({ value, events }) => [value, events])).toEqual([
      ["js_fatal", 2],
      ["js_error", 1],
    ]);
  });

  test("the kind breakdown keeps every platform and kind, even past ten pairs", async () => {
    const { projectId } = await seedProject(cloud.db, "0000000c06");
    const now = new Date().toISOString();
    const kinds = crashKind.options;
    const rows = (["ios", "android"] as const).flatMap((platform) => {
      const appId = `app_kindpairs${platform === "ios" ? "ios00" : "andr0"}`;
      return [
        cloud.db
          .prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at) VALUES (?1, ?2, ?3, 'dev.pairs', ?4, ?5)`)
          .bind(appId, projectId, platform, `nik_kindpairs${platform}`.padEnd(24, "0"), now),
        ...kinds.map((kind) =>
          cloud.db
            .prepare(
              `INSERT INTO crashes (app_id, event_id, group_id, session_id, install_hash, kind, fatal, attributed, occurred_at,
                 received_at, update_key, bundle_source)
               VALUES (?1, ?2, 'cccccccccccccccc', ?3, 'pair-install', ?4, 1, 1, ?5, ?5, 'embedded', 'embedded')`,
            )
            .bind(appId, uuidv7(), uuidv7(), kind, now),
        ),
      ];
    });
    await cloud.db.batch(rows);
    const breakdowns = await crashBreakdowns(cloud.db, projectId);
    expect(breakdowns.kinds).toHaveLength(kinds.length * 2);
    expect(new Set(breakdowns.kinds.map((row) => `${row.platform}:${row.value}`)).size).toBe(kinds.length * 2);
  });

  test("messages are scrubbed again on the Cloud", async () => {
    const install = installFirst();
    const sessionId = uuidv7();
    await send(install, [
      crash(sessionId, {
        kind: "js_error",
        exception: { type: "PaymentError" },
        message: "Card 4111111111111111 for ana@example.com declined",
        frames: [],
      }),
    ]);
    const row = await cloud.db.prepare(`SELECT message FROM crashes WHERE session_id = ?1`).bind(sessionId).first<{ message: string }>();
    expect(row?.message).toBe("Card [n] for [email] declined");
  });
});

describe("source maps", () => {
  test("uploads need a write token of the project that owns the app", async () => {
    const sha = "b".repeat(64);
    const unauthenticated = await cloud.fetch(`/v1/projects/${first.projectId}/sourcemaps/${sha}`, { method: "PUT", body: "{}" });
    expect(unauthenticated.status).toBe(401);
    expect((await uploadMap(sha, { token: `nct_${"0".repeat(40)}` })).status).toBe(401);
    // A token of another project, on its own path, for an app of the first project.
    expect((await uploadMap(sha, { token: second.token, projectId: second.projectId })).status).toBe(403);
    // A token of the first project on another project's path.
    expect((await uploadMap(sha, { projectId: second.projectId })).status).toBe(403);
    const { token: readOnly } = await createApiToken(cloud.db, { projectId: first.projectId, name: "read", scopes: ["read"] });
    expect((await uploadMap(sha, { token: readOnly })).status).toBe(403);
    const { token: updatesOnly } = await createApiToken(cloud.db, { projectId: first.projectId, name: "ota", scopes: ["updates:write"] });
    expect((await uploadMap(sha, { body: { bundleSha256: "c".repeat(64) } })).status).toBe(400);
    expect((await uploadMap(sha, { body: { map: { version: 3, sources: [], mappings: "!!" } } })).status).toBe(400);
    expect((await uploadMap(sha, { token: updatesOnly })).status).toBe(201);
    expect((await uploadMap(sha)).status).toBe(200);
    expect(await cloud.bucket.head(`sourcemaps/${apps.first}/${sha}.json`)).not.toBeNull();
    const rows = await cloud.db.prepare(`SELECT COUNT(*) AS n FROM source_maps WHERE bundle_sha256 = ?1`).bind(sha).first<{ n: number }>();
    expect(rows?.n).toBe(1);
  });

  test("JavaScript frames resolve with the map of the bundle that crashed", async () => {
    const install = installFirst("1.1.0");
    // Before the map exists the frames stay raw.
    const early = uuidv7();
    await send(install, [
      session(early, { source: "ota", updateId }),
      crash(early, { kind: "js_fatal", exception: { type: "TypeError" }, frames: jsFrames, bundle: { source: "ota", updateId } }),
    ]);
    const raw = await cloud.db
      .prepare(`SELECT symbolicated, bundle_sha256, group_id FROM crashes WHERE session_id = ?1`)
      .bind(early)
      .first<{ symbolicated: number; bundle_sha256: string; group_id: string }>();
    // The digest comes from the published update when neither the crash nor the session carried one.
    expect(raw).toMatchObject({ symbolicated: 0, bundle_sha256: otaSha });

    expect((await uploadMap(otaSha, { body: { updateId } })).status).toBe(201);
    const late = uuidv7();
    await send(install, [
      session(late, { source: "ota", updateId }),
      crash(late, {
        kind: "js_fatal",
        exception: { type: "TypeError" },
        message: "undefined is not an object",
        frames: [{ ...jsFrames[0]!, column: 130 }, ...jsFrames.slice(1)],
        bundle: { source: "ota", updateId },
      }),
    ]);
    const resolved = await cloud.db
      .prepare(`SELECT symbolicated, frames, group_id FROM crashes WHERE session_id = ?1`)
      .bind(late)
      .first<{ symbolicated: number; frames: string; group_id: string }>();
    expect(resolved?.symbolicated).toBe(1);
    const frames = JSON.parse(resolved!.frames) as { source?: { file: string; line: number; column: number; name?: string } }[];
    expect(frames.map((frame) => frame.source)).toEqual([
      { file: "src/lib/money.ts", line: 3, column: 4, name: "formatTotal" },
      { file: "src/screens/Checkout.tsx", line: 10, column: 2, name: "onPress" },
      { file: "node_modules/react/cjs/react.production.js", line: 41, column: 0, name: "renderWithHooks" },
    ]);
    const group = await cloud.db
      .prepare(`SELECT culprit FROM crash_groups WHERE app_id = ?1 AND id = ?2`)
      .bind(apps.first, resolved!.group_id)
      .first<{ culprit: string }>();
    expect(group?.culprit).toBe("formatTotal (src/lib/money.ts:3)");
    const detail = `/api/v1/projects/${first.projectId}/apps/${apps.first}/crashes/${resolved!.group_id}`;
    const fromApi = await cloud.fetch(detail, { headers: { authorization: `Bearer ${first.token}` } });
    expect(fromApi.status).toBe(200);
    expect(await fromApi.json()).toMatchObject({ latest: { symbolicated: 1, frames } });
    expect((await cloud.fetch(detail, { headers: { authorization: `Bearer ${second.token}` } })).status).toBe(404);

    // Another offset in the same function lands in the same group.
    const again = uuidv7();
    await send(install, [
      crash(again, {
        kind: "js_fatal",
        exception: { type: "TypeError" },
        frames: [{ ...jsFrames[0]!, column: 150 }, ...jsFrames.slice(1)],
        bundle: { source: "ota", updateId, sha256: otaSha },
      }),
    ]);
    const sameGroup = await cloud.db.prepare(`SELECT group_id FROM crashes WHERE session_id = ?1`).bind(again).first<{ group_id: string }>();
    expect(sameGroup?.group_id).toBe(resolved!.group_id);
  });
});

describe("source map release matching and limits", () => {
  const fingerprint = "f".repeat(64);
  const storeSha = "1".repeat(64);
  const simulatorSha = "2".repeat(64);
  const failedSha = "3".repeat(64);

  beforeAll(async () => {
    const build = (id: string, status: string, runtime: string, sha: string, minutesAgo: number) => {
      const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
      return cloud.db
        .prepare(
          `INSERT INTO builds (id, app_id, profile, distribution, status, version, build_number, runtime_fingerprint,
             embedded_sha256, started_at, updated_at)
           VALUES (?1, ?2, 'release', 'store', ?3, '3.0.0', '30', ?4, ?5, ?6, ?6)`,
        )
        .bind(id, apps.first, status, runtime, sha, at);
    };
    await cloud.db.batch([
      build(uuidv7(Date.now() - 30 * 60_000), "succeeded", fingerprint, storeSha, 30),
      // Newer, same version and build number: a local build with another runtime, and a failed one.
      build(uuidv7(Date.now() - 20 * 60_000), "succeeded", "d".repeat(64), simulatorSha, 20),
      build(uuidv7(Date.now() - 10 * 60_000), "failed", fingerprint, failedSha, 10),
    ]);
    for (const sha of [storeSha, simulatorSha, failedSha]) expect((await uploadMap(sha)).status).toBe(201);
  });

  test("an embedded bundle resolves to the finished build of its runtime", async () => {
    const install: Install = { ...installFirst("3.0.0"), buildNumber: "30", runtimeFingerprint: fingerprint };
    const sessionId = uuidv7();
    await send(install, [
      session(sessionId, { source: "embedded" }),
      crash(sessionId, { kind: "js_fatal", exception: { type: "TypeError" }, frames: jsFrames, bundle: { source: "embedded" } }),
    ]);
    const row = await cloud.db
      .prepare(`SELECT bundle_sha256, symbolicated, runtime_fingerprint FROM crashes WHERE session_id = ?1`)
      .bind(sessionId)
      .first();
    expect(row).toEqual({ bundle_sha256: storeSha, symbolicated: 1, runtime_fingerprint: fingerprint });
  });

  test("an unattributed crash of another build number does not take the reporting build's runtime", async () => {
    const install: Install = { ...installFirst("3.0.0"), buildNumber: "31", runtimeFingerprint: "9".repeat(64) };
    const reporter = uuidv7();
    await send(install, [
      crash(reporter, {
        kind: "native_crash",
        exception: { type: "EXC_BAD_ACCESS" },
        frames: [],
        bundle: { source: "unknown" },
        appVersion: "3.0.0",
        buildNumber: "30",
        attributed: false,
      }),
    ]);
    const row = await cloud.db.prepare(`SELECT build_number, runtime_fingerprint FROM crashes WHERE session_id = ?1`).bind(reporter).first();
    expect(row).toEqual({ build_number: "30", runtime_fingerprint: null });
  });

  test("a batch loads at most two maps it does not have cached", async () => {
    const digests = ["4", "5", "6"].map((digit) => digit.repeat(64));
    for (const sha of digests) expect((await uploadMap(sha)).status).toBe(201);
    const install = installFirst("1.4.0");
    const sessionIds = digests.map(() => uuidv7());
    await send(
      install,
      digests.map((sha, index) =>
        crash(sessionIds[index]!, { kind: "js_error", exception: { type: "LoadCapError" }, frames: jsFrames, bundle: { source: "embedded", sha256: sha } }),
      ),
    );
    const { results } = await cloud.db
      .prepare(`SELECT bundle_sha256, symbolicated FROM crashes WHERE exception_type = 'LoadCapError' ORDER BY bundle_sha256`)
      .all<{ bundle_sha256: string; symbolicated: number }>();
    expect(results.map((row) => row.symbolicated)).toEqual([1, 1, 0]);
    // The next batch finds the two maps cached and may load the third.
    const later = uuidv7();
    await send(install, [
      crash(later, { kind: "js_error", exception: { type: "LoadCapError" }, frames: jsFrames, bundle: { source: "embedded", sha256: digests[2] } }),
    ]);
    const third = await cloud.db.prepare(`SELECT symbolicated FROM crashes WHERE session_id = ?1`).bind(later).first<{ symbolicated: number }>();
    expect(third?.symbolicated).toBe(1);
  });

  test("a map with too many mappings is refused", async () => {
    const huge = { version: 3, sources: ["a.ts"], names: [], mappings: "A,".repeat(2_000_001).slice(0, -1) };
    const response = await uploadMap("7".repeat(64), { body: { map: huge } });
    expect(response.status).toBe(413);
  });

  test("a map with too many generated lines is refused, even without mappings", async () => {
    // 1 MB of JSON that would decode into a 4 MB line table.
    const empty = { version: 3, sources: ["a.ts"], names: [], mappings: ";".repeat(maxSourceMapLines) };
    expect((await uploadMap("8".repeat(64), { body: { map: empty } })).status).toBe(413);
    const fits = { ...empty, mappings: ";".repeat(maxSourceMapLines - 1) };
    expect((await uploadMap("8".repeat(64), { body: { map: fits } })).status).toBe(201);
  });
});

describe("source map cache", () => {
  /** A stored map whose `names` count about `megabytes` toward the cache; reports when it is decoded. */
  function storedMap(megabytes: number, onDecode: () => void) {
    let reads = 0;
    const map = { version: 3, sources: ["a.ts"], names: ["n".repeat((megabytes * 1024 * 1024) / 2)], get mappings() {
      // The first read measures the map, the second decodes it.
      reads += 1;
      if (reads === 2) onDecode();
      return "AAAAA";
    } };
    return map;
  }

  test("the cache counts sources and names and makes room before it decodes a map", async () => {
    const cachedAtDecode: number[] = [];
    const maps = new Map<string, ReturnType<typeof storedMap>>();
    const env = {
      DB: { prepare: () => ({ bind: (_app: string, sha: string) => ({ first: async () => ({ r2_key: sha }) }) }) },
      ARTIFACTS: { get: async (key: string) => ({ json: async () => maps.get(key) }) },
    } as unknown as Parameters<typeof sourceMapLookup>[0];
    const app = "app_cachetest00001";
    for (const sha of ["a", "b", "c"]) maps.set(sha, storedMap(20, () => cachedAtDecode.push(cachedSourceMapBytes())));
    const oldest = await sourceMapLookup(env, app, "a");
    expect(oldest!.bytes).toBeGreaterThan(20 * 1024 * 1024);
    expect(oldest!.find(1, 0)).toEqual({ file: "a.ts", line: 1, column: 0, name: expect.any(String) });
    await sourceMapLookup(env, app, "b");
    expect(cachedSourceMapBytes()).toBeGreaterThan(40 * 1024 * 1024);
    // A third 20 MB map would pass the 48 MB budget: the oldest is dropped before it is decoded.
    await sourceMapLookup(env, app, "c");
    expect(cachedAtDecode[2]! + oldest!.bytes).toBeLessThanOrEqual(maxCachedBytes);
    expect(cachedSourceMapBytes()).toBeLessThanOrEqual(maxCachedBytes);
    // A map larger than the whole budget empties the cache before decoding and is not kept.
    maps.set("d", storedMap(60, () => cachedAtDecode.push(cachedSourceMapBytes())));
    expect(await sourceMapLookup(env, app, "d")).toBeDefined();
    expect(cachedAtDecode[3]).toBe(0);
    expect(cachedSourceMapBytes()).toBe(0);
    forgetSourceMap(app, "d");
  });
});

describe("read models", () => {
  test("crash-free sessions and users per version and per update", async () => {
    const { projectId } = await seedProject(cloud.db, "0000000c03");
    const appId = "app_crashfreemath1";
    const key = "nik_crashfreemath0000001";
    await cloud.db
      .prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at) VALUES (?1, ?2, 'ios', 'dev.math', ?3, ?4)`)
      .bind(appId, projectId, key, new Date().toISOString())
      .run();
    const install = (version: string): Install => ({
      installId: crypto.randomUUID(),
      appId: "dev.math",
      platform: "ios",
      key,
      version,
      model: "iPhone17,1",
    });
    const fatal = { kind: "native_crash", exception: { type: "EXC_CRASH" }, frames: [], bundle: { source: "embedded" } };
    // 1.0.0: install A has two sessions, one crashed; install B one clean session.
    const a = install("1.0.0");
    const [a1, a2] = [uuidv7(), uuidv7()];
    await send(a, [session(a1, { source: "embedded" }), session(a2, { source: "embedded" }), crash(a1, fatal)]);
    await send(install("1.0.0"), [session(uuidv7(), { source: "embedded" })]);
    // 1.1.0 on an OTA update: one session with only a non-fatal JS error.
    const ota = uuidv7(Date.now() - 3_600_000);
    const c = install("1.1.0");
    const c1 = uuidv7();
    await send(c, [
      session(c1, { source: "ota", updateId: ota }),
      crash(c1, { kind: "js_error", exception: { type: "Error" }, frames: [], bundle: { source: "ota", updateId: ota } }),
    ]);
    // An unattributed fatal crash never marks the reporting session as crashed, but counts its install.
    const d = install("1.1.0");
    const d1 = uuidv7();
    await send(d, [
      session(d1, { source: "ota", updateId: ota }),
      crash(d1, { ...fatal, bundle: { source: "ota", updateId: ota }, attributed: false }),
    ]);

    const free = await crashFree(cloud.db, projectId);
    expect(free.totals).toEqual({ sessions: 5, crashed_sessions: 1, users: 4, crashed_users: 2, crashes: 3, fatal_crashes: 2 });
    const version = (value: string) => free.versions.find((row) => row.app_version === value);
    expect(version("1.0.0")).toMatchObject({ sessions: 3, crashed_sessions: 1, users: 2, crashed_users: 1 });
    expect(version("1.1.0")).toMatchObject({ sessions: 2, crashed_sessions: 0, users: 2, crashed_users: 1 });
    const update = (value: string) => free.updates.find((row) => row.update_key === value);
    expect(update("embedded")).toMatchObject({ sessions: 3, crashed_sessions: 1, crashed_users: 1 });
    expect(update(ota)).toMatchObject({ sessions: 2, crashed_sessions: 0, users: 2, crashed_users: 1 });

    const groups = await listCrashGroups(cloud.db, projectId);
    expect(groups.map((group) => [group.kind, group.events, group.users])).toEqual([
      ["native_crash", 2, 2],
      ["js_error", 1, 1],
    ]);
    const breakdowns = await crashBreakdowns(cloud.db, projectId);
    expect(breakdowns.models).toEqual([{ platform: "ios", value: "iPhone17,1", events: 3, users: 3 }]);
    expect(breakdowns.os[0]).toMatchObject({ value: "26.5", events: 3 });

    const detail = await getCrashGroup(cloud.db, projectId, appId, groups[0]!.id);
    expect(detail).toMatchObject({ events: 2, users: 2 });
    expect(detail?.daily.at(-1)?.events).toBe(2);
    expect(detail?.releases.map((row) => row.app_version).sort()).toEqual(["1.0.0", "1.1.0"]);
    expect(detail?.recent).toHaveLength(2);
    expect(detail?.models).toEqual([{ platform: "ios", value: "iPhone17,1", events: 2, users: 2 }]);
  });

  test("projects never see each other's crashes", async () => {
    // A session id repeated in another app must not mark this app's session crashed.
    const shared = uuidv7();
    const android: Install = {
      installId: crypto.randomUUID(),
      appId: otherBundle,
      platform: "android",
      key: keys.second,
      model: "Pixel 7a",
    };
    await send(android, [
      session(shared, { source: "embedded" }),
      crash(shared, { kind: "anr", exception: { type: "ANR" }, frames: [{ type: "jvm", symbol: "dev.other.Main.onCreate" }] }),
    ]);
    await send(installFirst(), [session(shared, { source: "embedded" })]);

    const firstGroups = await listCrashGroups(cloud.db, first.projectId);
    const secondGroups = await listCrashGroups(cloud.db, second.projectId);
    expect(firstGroups.every((group) => group.app_id === apps.first)).toBe(true);
    expect(secondGroups.map((group) => [group.app_id, group.kind])).toEqual([[apps.second, "anr"]]);
    expect(await getCrashGroup(cloud.db, first.projectId, apps.second, secondGroups[0]!.id)).toBeNull();
    expect(await getCrashGroup(cloud.db, second.projectId, apps.second, secondGroups[0]!.id)).not.toBeNull();
    const secondFree = await crashFree(cloud.db, second.projectId);
    expect(secondFree.totals).toMatchObject({ sessions: 1, crashed_sessions: 1, crashes: 1 });
    const firstShared = await cloud.db
      .prepare(`SELECT EXISTS (SELECT 1 FROM crashes c WHERE c.app_id = ?1 AND c.session_id = ?2) AS crashed`)
      .bind(apps.first, shared)
      .first<{ crashed: number }>();
    expect(firstShared?.crashed).toBe(0);
    expect((await crashBreakdowns(cloud.db, second.projectId)).models).toEqual([
      { platform: "android", value: "Pixel 7a", events: 1, users: 1 },
    ]);
  });
});

test("retention drops old crashes, stale groups and year-old source maps", async () => {
  const now = Date.now();
  const old = new Date(now - 15 * 86_400_000).toISOString();
  const stale = new Date(now - 91 * 86_400_000).toISOString();
  const yearOld = new Date(now - 366 * 86_400_000).toISOString();
  const key = `sourcemaps/${apps.first}/${"d".repeat(64)}.json`;
  await cloud.bucket.put(key, "{}");
  await cloud.db.batch([
    cloud.db
      .prepare(
        `INSERT INTO crashes (app_id, event_id, group_id, session_id, install_hash, kind, fatal, attributed, occurred_at,
           received_at, update_key, bundle_source)
         VALUES (?1, ?2, 'aaaaaaaaaaaaaaaa', ?3, 'old-install', 'native_crash', 1, 1, ?4, ?4, 'embedded', 'embedded')`,
      )
      .bind(apps.first, uuidv7(), uuidv7(), old),
    cloud.db
      .prepare(
        `INSERT INTO crash_groups (app_id, id, kind, fatal, occurrences, first_seen_at, last_seen_at)
         VALUES (?1, 'bbbbbbbbbbbbbbbb', 'native_crash', 1, 1, ?2, ?2)`,
      )
      .bind(apps.first, stale),
    cloud.db
      .prepare(`INSERT INTO source_maps (app_id, bundle_sha256, r2_key, size, uploaded_at) VALUES (?1, ?2, ?3, 2, ?4)`)
      .bind(apps.first, "d".repeat(64), key, yearOld),
  ]);
  const result = await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket }, now);
  expect(result).toMatchObject({ crashes: 1, crashGroups: 1, sourceMaps: 1 });
  expect(await cloud.bucket.head(key)).toBeNull();
  expect(await cloud.db.prepare(`SELECT COUNT(*) AS n FROM source_maps WHERE r2_key = ?1`).bind(key).first()).toEqual({ n: 0 });
  // Recent maps stay.
  expect(await cloud.db.prepare(`SELECT COUNT(*) AS n FROM source_maps WHERE bundle_sha256 = ?1`).bind(otaSha).first()).toEqual({ n: 1 });
});
