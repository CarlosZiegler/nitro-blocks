import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { uuidv7 } from "nitro-blocks-cloud-contract";
import { getProject, listBuilds, listLaunchFailures, listSessions } from "../src/data/queries.ts";
import type { UpdateRow } from "nitro-blocks-cloud-contract";
import {
  activeDevices,
  adoptionCurves,
  buildTrend,
  failureReasons,
  launchHealth,
  launchTrend,
  leadTimes,
  rollbackTotals,
} from "../src/data/trends.ts";
import { dayRange, inWindow, windowStart } from "../src/lib/days.ts";
import {
  leadSeconds,
  percentile,
  sizeJumps,
  summarizeBuilds,
  summarizeLeadTimes,
  updateRates,
  type BuildRun,
} from "../src/lib/stats.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

// A fixed clock: Monday 2026-06-15, 12:00 UTC. Windows end today and start at 00:00 UTC.
const now = Date.parse("2026-06-15T12:00:00.000Z");
const at = (daysBack: number, time = "10:00:00") =>
  `${new Date(now - daysBack * 86_400_000).toISOString().slice(0, 10)}T${time}.000Z`;

describe("windows", () => {
  test("a window is today plus the previous UTC days", () => {
    expect(dayRange(3, now)).toEqual(["2026-06-13", "2026-06-14", "2026-06-15"]);
    expect(windowStart(7, now)).toBe("2026-06-09T00:00:00.000Z");
    expect(windowStart(30, now)).toBe("2026-05-17T00:00:00.000Z");
    expect(inWindow("2026-06-09T00:00:00.000Z", 7, now)).toBe(true);
    expect(inWindow("2026-06-08T23:59:59.999Z", 7, now)).toBe(false);
    // A timestamp from a device clock far in the future is outside the window.
    expect(inWindow("2026-06-16T12:00:00.000Z", 7, now)).toBe(false);
  });

  test("UTC days do not shift with the server time zone", () => {
    expect(dayRange(1, Date.parse("2026-06-15T23:59:59.000-03:00"))).toEqual(["2026-06-16"]);
    expect(dayRange(1, Date.parse("2026-06-16T00:30:00.000+02:00"))).toEqual(["2026-06-15"]);
  });
});

describe("pure aggregations", () => {
  test("percentile uses the nearest rank", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([5], 0.95)).toBe(5);
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2);
    expect(percentile(Array.from({ length: 20 }, (_, index) => index + 1), 0.95)).toBe(19);
  });

  const run = (overrides: Partial<BuildRun>): BuildRun => ({
    id: uuidv7(),
    platform: "ios",
    profile: "production",
    status: "succeeded",
    version: "1.0.0",
    build_number: "1",
    started_at: at(0),
    finished_at: at(0),
    seconds: 600,
    artifact_kind: "ipa",
    artifact_size: 40_000_000,
    ...overrides,
  });

  test("build summary counts outcomes and times per window and platform", () => {
    const runs = [
      run({ started_at: at(1), seconds: 600 }),
      run({ started_at: at(2), seconds: 900 }),
      run({ started_at: at(3), status: "failed", seconds: 60 }),
      run({ started_at: at(4), status: "canceled", seconds: 30 }),
      run({ started_at: at(10), seconds: 1200 }),
      run({ started_at: at(20), status: "failed", seconds: 100 }),
      run({ platform: "android", started_at: at(1), seconds: 300, artifact_kind: "aab" }),
    ];
    const week = summarizeBuilds(runs, { days: 7, platform: "ios", now });
    expect(week).toEqual({ attempts: 4, succeeded: 2, failed: 1, successRate: 2 / 3, p50: 600, p95: 900, timed: 2 });
    const twoWeeks = summarizeBuilds(runs, { days: 14, platform: "ios", now });
    expect([twoWeeks.attempts, twoWeeks.succeeded, twoWeeks.p50, twoWeeks.p95]).toEqual([5, 3, 900, 1200]);
    expect(summarizeBuilds(runs, { days: 30, platform: "ios", now }).successRate).toBe(3 / 5);
    expect(summarizeBuilds(runs, { days: 7, platform: "android", now }).p50).toBe(300);
    expect(summarizeBuilds([], { days: 7, now })).toEqual({
      attempts: 0,
      succeeded: 0,
      failed: 0,
      successRate: null,
      p50: null,
      p95: null,
      timed: 0,
    });
  });

  test("lead time runs from the commit to the store confirmation", () => {
    const rows = [
      { committed_at: at(1, "08:00:00"), testers_at: at(1, "10:30:00"), platform: "ios" as const },
      { committed_at: at(3, "08:00:00"), testers_at: at(2, "08:00:00"), platform: "ios" as const },
      { committed_at: null, testers_at: at(1), platform: "ios" as const },
      { committed_at: at(12, "08:00:00"), testers_at: at(12, "09:00:00"), platform: "android" as const },
    ].map((row) => ({ build_id: uuidv7(), version: "1", build_number: "1", store: "x", track: null, started_at: at(20), ...row }));
    expect(leadSeconds(rows[0]!)).toBe(9000);
    expect(leadSeconds(rows[2]!)).toBeNull();
    expect(summarizeLeadTimes(rows, { days: 7, now })).toEqual({ reached: 3, measured: 2, p50: 9000, p95: 86_400 });
    expect(summarizeLeadTimes(rows, { days: 14, platform: "android", now })).toEqual({
      reached: 1,
      measured: 1,
      p50: 3600,
      p95: 3600,
    });
    expect(summarizeLeadTimes(rows, { days: 7, platform: "android", now }).reached).toBe(0);
  });

  test("size jumps compare consecutive artifacts of the same platform, profile and kind", () => {
    const runs = [
      run({ id: "a", started_at: at(5), artifact_size: 40_000_000 }),
      run({ id: "b", started_at: at(4), artifact_size: 41_000_000 }),
      run({ id: "c", started_at: at(3), artifact_size: 48_380_000 }),
      run({ id: "d", started_at: at(2), artifact_size: 99_000_000, status: "failed" }),
      run({ id: "e", started_at: at(1), artifact_size: 10_000_000, profile: "preview" }),
      run({ id: "f", started_at: at(1), artifact_size: 20_000_000, platform: "android", artifact_kind: "aab" }),
    ];
    const jumps = sizeJumps(runs);
    expect(jumps.map((jump) => [jump.id, jump.previousId, Math.round(jump.change * 100)])).toEqual([["c", "b", 18]]);
    expect(sizeJumps([])).toEqual([]);
  });

  test("update rates divide by the installs that reached the previous step", () => {
    expect(updateRates({ offered: 10, staged: 9, executed: 8, confirmed: 6, rejected: 1, rolledBack: 2 })).toEqual({
      bootstrap: 0.75,
      rollback: 0.25,
      failedApply: 0.1,
    });
    expect(updateRates({ offered: 0, staged: 0, executed: 0, confirmed: 0, rejected: 0, rolledBack: 0 })).toEqual({
      bootstrap: null,
      rollback: null,
      failedApply: null,
    });
  });
});

describe("queries", () => {
  let cloud: TestCloud;
  let mine: Awaited<ReturnType<typeof seedProject>>;
  let other: Awaited<ReturnType<typeof seedProject>>;
  let empty: Awaited<ReturnType<typeof seedProject>>;
  const fingerprint = "a".repeat(64);
  const nextFingerprint = "b".repeat(64);
  const appIds: Record<string, string> = {};

  async function report(project: { projectId: string; token: string }, bundleId: string, body: Record<string, unknown>) {
    const buildId = uuidv7();
    const response = await cloud.fetch(`/v1/projects/${project.projectId}/builds/${buildId}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${project.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        schema: 1,
        buildId,
        appId: bundleId,
        platform: "ios",
        profile: "production",
        distribution: "store",
        status: "succeeded",
        version: "1.0.0",
        buildNumber: "1",
        tool: { name: "nitro-ship", version: "0.1.0" },
        ...body,
      }),
    });
    expect(response.status).toBe(201);
    return buildId;
  }

  async function submit(project: { token: string }, buildId: string, status: string, finishedAt: string) {
    const submissionId = uuidv7();
    const response = await cloud.fetch(`/v1/builds/${buildId}/submissions/${submissionId}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${project.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        schema: 1,
        submissionId,
        buildId,
        store: "app-store-connect",
        track: "testflight",
        status,
        startedAt: finishedAt,
        finishedAt,
      }),
    });
    expect(response.status).toBeLessThan(300);
  }

  type SentEvent = string | { type: string; detail?: string; update?: string };

  /** One event as the ingestion would write it; the trigger keeps the daily counts. */
  function event(appId: string, sessionId: string, install: string, sent: SentEvent, occurredAt: string, update = "embedded") {
    const { type, detail = null, update: key = update } = typeof sent === "string" ? { type: sent } : sent;
    return (
      cloud.db
        .prepare(
          `INSERT INTO events (app_id, event_id, session_id, install_hash, type, update_key, detail, occurred_at, received_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
        )
        // nitro-observe sends launch_failed without a detail; the reasons query names it.
        .bind(appId, uuidv7(), sessionId, install, type, key, detail, occurredAt)
    );
  }

  /** Writes a session row and its events as the ingestion would; the triggers keep the aggregates. */
  async function session(
    appId: string,
    install: string,
    startedAt: string,
    options: { version?: string; os?: string; fingerprint?: string; update?: string; events?: SentEvent[] } = {},
  ) {
    const id = uuidv7();
    const row = cloud.db
      .prepare(
        `INSERT INTO app_sessions (id, app_id, install_hash, started_at, received_at, bundle_source, update_id,
           runtime_fingerprint, channel, app_version, build_number, os_version)
         VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, 'production', ?8, '1', ?9)`,
      )
      .bind(
        id,
        appId,
        install,
        startedAt,
        options.update ? "ota" : "embedded",
        options.update ?? null,
        options.fingerprint ?? fingerprint,
        options.version ?? "1.0.0",
        options.os ?? "26.1",
      );
    // One round trip per session, in insertion order, so the triggers see the session before its events.
    const events = ["session_started", ...(options.events ?? [])].map((sent) =>
      event(appId, id, install, sent, startedAt, options.update),
    );
    await cloud.db.batch([row, ...events]);
    return id;
  }

  beforeAll(async () => {
    cloud = await startCloud();
    mine = await seedProject(cloud.db, "0000000001");
    other = await seedProject(cloud.db, "0000000002");
    empty = await seedProject(cloud.db, "0000000003");

    // Builds: two in the last week, one 10 days ago, one 40 days ago (outside every window).
    const runtime = { runtimeFingerprint: fingerprint, frameworkId: "f".repeat(64), hbcVersion: 96, descriptorSource: "descriptor" };
    const recent = await report(mine, "dev.mine.app", {
      runtime,
      git: { commit: "abcdef1", committedAt: at(1, "07:00:00") },
      startedAt: at(1, "08:00:00"),
      finishedAt: at(1, "08:10:00"),
      artifact: { kind: "ipa", fileName: "App.ipa", sha256: "1".repeat(64), size: 40_000_000 },
    });
    await submit(mine, recent, "uploading", at(1, "08:11:00"));
    await submit(mine, recent, "available_to_testers", at(1, "09:00:00"));
    await report(mine, "dev.mine.app", { status: "failed", startedAt: at(2, "08:00:00"), finishedAt: at(2, "08:01:00") });
    await report(mine, "dev.mine.app", { startedAt: at(10, "08:00:00"), finishedAt: at(10, "08:20:00") });
    await report(mine, "dev.mine.app", { startedAt: at(40, "08:00:00"), finishedAt: at(40, "08:20:00") });
    const foreign = await report(other, "dev.other.app", {
      git: { commit: "abcdef2", committedAt: at(1, "07:00:00") },
      startedAt: at(1, "08:00:00"),
      finishedAt: at(1, "08:05:00"),
    });
    await submit(other, foreign, "available_to_testers", at(1, "09:00:00"));

    for (const [key, bundleId] of [["mine", "dev.mine.app"], ["other", "dev.other.app"]] as const) {
      const row = await cloud.db.prepare(`SELECT id FROM apps WHERE bundle_id = ?1`).bind(bundleId).first<{ id: string }>();
      appIds[key] = row!.id;
    }
    const app = appIds.mine!;
    // Install A: two healthy sessions this week on 1.0.0 / iOS 26.1.
    await session(app, "install-a", at(1));
    await session(app, "install-a", at(0, "09:00:00"));
    // Install B: one failed and one healthy launch this week on 1.1.0 / iOS 18.6.
    await session(app, "install-b", at(2), { version: "1.1.0", os: "18.6", events: ["launch_failed"] });
    await session(app, "install-b", at(2, "10:05:00"), { version: "1.1.0", os: "18.6" });
    // Install C: last seen 10 days ago; counts in 14 days, not in 7.
    await session(app, "install-c", at(10), { os: "18.6" });
    // Another project's install never shows up here.
    await session(appIds.other!, "install-z", at(1), { events: ["launch_failed"] });
  }, setupTimeout);
  afterAll(() => cloud.dispose());

  test("build trend fills every day of the window and stays inside the project", async () => {
    const week = await buildTrend(cloud.db, mine.projectId, { days: 7, now });
    expect(week.days).toHaveLength(7);
    expect(week.days.at(-1)!.day).toBe("2026-06-15");
    expect(week.runs.map((run) => run.status).sort()).toEqual(["failed", "succeeded"]);
    expect(week.runs.find((run) => run.status === "succeeded")!.seconds).toBe(600);
    const month = await buildTrend(cloud.db, mine.projectId, { days: 30, now });
    expect(month.runs).toHaveLength(3);
    expect(month.days.reduce((sum, day) => sum + day.succeeded + day.failed, 0)).toBe(3);
    const none = await buildTrend(cloud.db, empty.projectId, { days: 30, now });
    expect(none.runs).toEqual([]);
    expect(none.days.every((day) => day.succeeded + day.failed + day.other === 0)).toBe(true);
  });

  test("lead times use the reported commit time and the first testers confirmation", async () => {
    const rows = await leadTimes(cloud.db, mine.projectId, { days: 30, now });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.committed_at).toBe(at(1, "07:00:00"));
    expect(rows[0]!.testers_at).toBe(at(1, "09:00:00"));
    expect(leadSeconds(rows[0]!)).toBe(7200);
    expect(await leadTimes(cloud.db, empty.projectId, { days: 30, now })).toEqual([]);
  });

  test("launch health counts sessions and installs with a failed launch per window", async () => {
    const week = await launchHealth(cloud.db, mine.projectId, { days: 7, now });
    expect(
      week.versions.map((row) => [row.app_version, row.sessions, row.failed_sessions, row.installs, row.failed_installs]),
    ).toEqual([
      ["1.1.0", 2, 1, 1, 1],
      ["1.0.0", 2, 0, 1, 0],
    ]);
    expect(week.totals).toEqual({ sessions: 4, failed_sessions: 1, installs: 2, failed_installs: 1 });
    const twoWeeks = await launchHealth(cloud.db, mine.projectId, { days: 14, now });
    expect(twoWeeks.versions.find((row) => row.app_version === "1.0.0")!.sessions).toBe(3);
    expect(twoWeeks.totals.installs).toBe(3);
    expect(await launchHealth(cloud.db, empty.projectId, { days: 14, now })).toEqual({
      totals: { sessions: 0, failed_sessions: 0, installs: 0, failed_installs: 0 },
      versions: [],
    });
    expect(await rollbackTotals(cloud.db, empty.projectId, { days: 14, now })).toEqual({ events: 0, installs: 0 });
  });

  test("active devices break down the installs seen in the window", async () => {
    const week = await activeDevices(cloud.db, mine.projectId, { days: 7, now });
    expect(week.total).toBe(2);
    expect(week.byVersion.map((row) => [row.value, row.installs])).toEqual([
      ["1.1.0 (1)", 1],
      ["1.0.0 (1)", 1],
    ]);
    expect(week.byOs.map((row) => row.value).sort()).toEqual(["18.6", "26.1"]);
    expect(week.byRuntime).toEqual([{ platform: "ios", value: fingerprint, installs: 2 }]);
    expect((await activeDevices(cloud.db, mine.projectId, { days: 14, now })).total).toBe(3);
    expect(await activeDevices(cloud.db, empty.projectId, { days: 7, now })).toEqual({
      total: 0,
      byVersion: [],
      byRuntime: [],
      byOs: [],
    });
  });

  test("launch trend and failure reasons come from this project's events only", async () => {
    const launches = await launchTrend(cloud.db, mine.projectId, { days: 7, now });
    expect(launches).toHaveLength(7);
    expect(launches.reduce((sum, day) => sum + day.launches, 0)).toBe(4);
    expect(launches.reduce((sum, day) => sum + day.failures, 0)).toBe(1);
    expect((await launchTrend(cloud.db, mine.projectId, { days: 14, now })).reduce((sum, day) => sum + day.launches, 0)).toBe(5);
    const reasons = await failureReasons(cloud.db, mine.projectId, { days: 14, now });
    expect(reasons).toEqual([{ type: "launch_failed", detail: "launch-failed", events: 1, installs: 1 }]);
    expect(await failureReasons(cloud.db, empty.projectId, { days: 14, now })).toEqual([]);
  });

  test("adoption counts only installs on the update's runtime fingerprint as eligible", async () => {
    const app = appIds.mine!;
    const updateId = uuidv7();
    // Two installs on the next fingerprint; one confirms the update.
    await session(app, "install-d", at(1), { fingerprint: nextFingerprint });
    await session(app, "install-e", at(1), { fingerprint: nextFingerprint });
    await session(app, "install-d", at(0, "08:00:00"), {
      fingerprint: nextFingerprint,
      update: updateId,
      events: ["ota_executed", "ota_ready"],
    });
    const update = {
      id: updateId,
      app_id: app,
      platform: "ios",
      channel: "production",
      sequence: 1,
      rollout: 100,
      runtime_fingerprint: nextFingerprint,
      created_at: at(1),
    } as UpdateRow;
    const [curve] = await adoptionCurves(cloud.db, [update], now);
    expect(curve!.population).toBe(2);
    expect(curve!.points.at(-1)).toEqual({ day: "2026-06-15", confirmed: 1 });
    expect(curve!.points.at(-2)!.confirmed).toBe(0);
  });

  describe("aggregation across versions, reasons and apps", () => {
    let project: Awaited<ReturnType<typeof seedProject>>;
    const ids: Record<"ios" | "android", string> = { ios: "", android: "" };

    beforeAll(async () => {
      project = await seedProject(cloud.db, "0000000004");
      for (const platform of ["ios", "android"] as const) {
        await report(project, "dev.agg.app", { platform, startedAt: at(5, "08:00:00"), finishedAt: at(5, "08:10:00") });
        const row = await cloud.db
          .prepare(`SELECT id FROM apps WHERE bundle_id = 'dev.agg.app' AND platform = ?1`)
          .bind(platform)
          .first<{ id: string }>();
        ids[platform] = row!.id;
      }
    });

    test("an install that upgrades inside the window counts once in the totals", async () => {
      // install-u fails on 1.0.0, then upgrades to 1.1.0 and launches fine; install-v only runs 1.1.0.
      await session(ids.ios, "install-u", at(3), { events: ["launch_failed"] });
      await session(ids.ios, "install-u", at(3, "10:01:00"));
      await session(ids.ios, "install-u", at(1), { version: "1.1.0" });
      await session(ids.ios, "install-v", at(1), { version: "1.1.0" });
      const week = await launchHealth(cloud.db, project.projectId, { days: 7, now });
      expect(
        week.versions.map((row) => [row.app_version, row.sessions, row.failed_sessions, row.installs, row.failed_installs]),
      ).toEqual([
        ["1.1.0", 2, 0, 2, 0],
        ["1.0.0", 2, 1, 1, 1],
      ]);
      // Summing the rows would say 3 installs, 1 affected (67 % failure-free).
      expect(week.totals).toEqual({ sessions: 4, failed_sessions: 1, installs: 2, failed_installs: 1 });
      const devices = await activeDevices(cloud.db, project.projectId, { days: 7, now });
      expect(devices.total).toBe(week.totals.installs);
      expect(devices.byVersion.map((row) => row.value)).toEqual(["1.1.0 (1)"]);
    });

    test("rollbacks count installs and events over every reason, beyond the top eight", async () => {
      const update = uuidv7();
      // install-r rolls back twice for two reasons, install-s once.
      await session(ids.android, "install-r", at(2), {
        events: [
          { type: "ota_rolled_back", detail: "launch-failed", update },
          { type: "ota_rolled_back", detail: "attempt-limit", update },
        ],
      });
      await session(ids.android, "install-s", at(2), { events: [{ type: "ota_rolled_back", detail: "launch-failed", update }] });
      // Nine louder reasons push the rollbacks out of the top eight.
      for (let index = 1; index <= 9; index += 1) {
        const events = Array.from({ length: 3 }, () => ({ type: "ota_rejected", detail: `reason-${index}`, update }));
        await session(ids.android, `install-x${index}`, at(1), { events });
      }
      const reasons = await failureReasons(cloud.db, project.projectId, { days: 14, now });
      expect(reasons).toHaveLength(8);
      expect(reasons.some((row) => row.type === "ota_rolled_back")).toBe(false);
      expect(await rollbackTotals(cloud.db, project.projectId, { days: 14, now })).toEqual({ events: 3, installs: 2 });
      // Outside the window nothing counts.
      expect(await rollbackTotals(cloud.db, project.projectId, { days: 1, now })).toEqual({ events: 0, installs: 0 });
    });

    test("events never attach to a session of another app with the same session id", async () => {
      const install = "install-same-hash";
      const iosSession = await session(ids.ios, install, at(0, "08:00:00"), { version: "1.1.0" });
      // The Android app (same project) and another project's app send events under that session id.
      await event(ids.android, iosSession, install, "launch_failed", at(0, "08:00:01")).run();
      await event(ids.android, iosSession, install, "ota_ready", at(0, "08:00:02")).run();
      await event(appIds.other!, iosSession, install, "launch_failed", at(0, "08:00:03")).run();
      const listed = (await listSessions(cloud.db, project.projectId)).find((row) => row.id === iosSession)!;
      expect([listed.failed, listed.confirmed]).toEqual([0, 0]);
      const week = await launchHealth(cloud.db, project.projectId, { days: 7, now });
      expect(week.totals.failed_sessions).toBe(1);
      expect(week.versions.find((row) => row.app_version === "1.1.0")!.failed_sessions).toBe(0);
      const failure = (await listLaunchFailures(cloud.db, project.projectId)).find(
        (row) => row.session_id === iosSession && row.type === "launch_failed",
      )!;
      expect([failure.platform, failure.session_bundle, failure.app_version]).toEqual(["android", null, null]);
      // The same install hash in two apps is two installs.
      const reasons = await failureReasons(cloud.db, project.projectId, { days: 1, now });
      expect(reasons.find((row) => row.type === "launch_failed")).toEqual({
        type: "launch_failed",
        detail: "launch-failed",
        events: 1,
        installs: 1,
      });
    });
  });

  test("a project is only visible to its own organization", async () => {
    expect(await getProject(cloud.db, mine.orgId, mine.projectId)).not.toBeNull();
    expect(await getProject(cloud.db, other.orgId, mine.projectId)).toBeNull();
    expect((await listBuilds(cloud.db, other.projectId)).every((build) => build.bundle_id === "dev.other.app")).toBe(true);
  });
});
