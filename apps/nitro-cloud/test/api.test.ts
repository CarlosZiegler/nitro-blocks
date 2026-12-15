import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { hashInstallId, sha256Hex, uuidv7 } from "nitro-blocks-cloud-contract";
import { funnelsFor, getBuildDetail, getUpdateDetail, listLaunchFailures, listSessions } from "../src/data/queries.ts";
import { uploadArtifact } from "../src/api/artifacts.ts";
import { applyRetention } from "../src/api/retention.ts";
import { githubCallback, githubLogin } from "../src/api/auth.ts";
import { ingestEvents, reserveIngestBatch } from "../src/api/ingest.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

const fingerprint = "c".repeat(64);
const bundleId = "com.example.nitroui";
let cloud: TestCloud;
let project: Awaited<ReturnType<typeof seedProject>>;

beforeAll(async () => {
  cloud = await startCloud();
  project = await seedProject(cloud.db);
}, setupTimeout);
afterAll(() => cloud.dispose());

const auth = (token = project.token) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });
const started = () => new Date().toISOString();

function buildBody(buildId: string, overrides: Record<string, unknown> = {}) {
  return {
    schema: 1,
    buildId,
    appId: bundleId,
    platform: "ios",
    profile: "production",
    distribution: "store",
    status: "succeeded",
    version: "1.0.0",
    buildNumber: "7",
    phases: [{ name: "build", status: "succeeded", startedAt: started(), finishedAt: started() }],
    runtime: { runtimeFingerprint: fingerprint, frameworkId: "f".repeat(64), hbcVersion: 96, descriptorSource: "descriptor" },
    embedded: { sha256: "e".repeat(64), size: 1234 },
    tool: { name: "nitro-ship", version: "0.1.0" },
    startedAt: started(),
    finishedAt: started(),
    ...overrides,
  };
}

async function putBuild(buildId: string, overrides: Record<string, unknown> = {}, token?: string) {
  return cloud.fetch(`/v1/projects/${project.projectId}/builds/${buildId}`, {
    method: "PUT",
    headers: auth(token),
    body: JSON.stringify(buildBody(buildId, overrides)),
  });
}

async function ingestKey(): Promise<string> {
  const row = await cloud.db
    .prepare(`SELECT ingest_key FROM apps WHERE bundle_id = ?1 AND platform = 'ios'`)
    .bind(bundleId)
    .first<{ ingest_key: string }>();
  return row!.ingest_key;
}

describe("builds and submissions", () => {
  test("rejects missing and foreign tokens", async () => {
    const id = uuidv7();
    expect((await cloud.fetch(`/v1/projects/${project.projectId}/builds/${id}`, { method: "PUT", body: "{}" })).status).toBe(401);
    const other = await seedProject(cloud.db, "0000000002");
    expect((await putBuild(id, {}, other.token)).status).toBe(403);
  });

  test("two builds with one fingerprint stay separate; a failed build without artifact is recorded", async () => {
    const first = uuidv7();
    const second = uuidv7();
    const failed = uuidv7();
    expect((await putBuild(first)).status).toBe(201);
    expect((await putBuild(second, { buildNumber: "8" })).status).toBe(201);
    const failure = await putBuild(failed, {
      status: "failed",
      runtime: undefined,
      embedded: undefined,
      error: { code: "COMMAND", message: "xcodebuild archive failed (65)" },
      logSummary: "** ARCHIVE FAILED **",
    });
    expect(failure.status).toBe(201);
    const detail = await getBuildDetail(cloud.db, project.projectId, second);
    expect(detail?.sameFingerprint.map((build) => build.id)).toContain(first);
    expect(detail?.runtime?.hbc_version).toBe(96);
    const failedDetail = await getBuildDetail(cloud.db, project.projectId, failed);
    expect(failedDetail?.build.status).toBe("failed");
    expect(failedDetail?.build.error_message).toContain("archive failed");
  });

  test("PUT is idempotent and a late running report never reopens a finished build", async () => {
    const id = uuidv7();
    expect((await putBuild(id, { status: "running", finishedAt: undefined })).status).toBe(201);
    expect((await putBuild(id)).status).toBe(200);
    const late = await putBuild(id, { status: "running", finishedAt: undefined });
    expect(await late.json()).toMatchObject({ ignored: true, status: "succeeded" });
    const count = await cloud.db.prepare(`SELECT COUNT(*) AS n FROM builds WHERE id = ?1`).bind(id).first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  test("report timestamps with an offset are stored in UTC", async () => {
    const id = uuidv7();
    const offsets = {
      startedAt: "2026-06-15T23:30:00-03:00",
      finishedAt: "2026-06-16T04:40:00+02:00",
      git: { commit: "abcdef1", committedAt: "2026-06-15T20:00:00-03:00" },
    };
    expect((await putBuild(id, offsets)).status).toBe(201);
    const row = await cloud.db
      .prepare(`SELECT started_at, finished_at, git_committed_at FROM builds WHERE id = ?1`)
      .bind(id)
      .first<{ started_at: string; finished_at: string; git_committed_at: string }>();
    expect(row).toEqual({
      started_at: "2026-06-16T02:30:00.000Z",
      finished_at: "2026-06-16T02:40:00.000Z",
      git_committed_at: "2026-06-15T23:00:00.000Z",
    });
  });

  test("submission needs its build and records the store status", async () => {
    const buildId = uuidv7();
    await putBuild(buildId);
    const submissionId = uuidv7();
    const body = {
      schema: 1,
      submissionId,
      buildId,
      store: "app-store-connect",
      status: "processing",
      startedAt: started(),
    };
    const missing = await cloud.fetch(`/v1/builds/${uuidv7()}/submissions/${submissionId}`, {
      method: "PUT",
      headers: auth(),
      body: JSON.stringify({ ...body, buildId: undefined }),
    });
    expect(missing.status).toBe(400);
    const put = (status: string) =>
      cloud.fetch(`/v1/builds/${buildId}/submissions/${submissionId}`, {
        method: "PUT",
        headers: auth(),
        body: JSON.stringify({
          ...body,
          status,
          storeUrl: "https://appstoreconnect.apple.com/apps/1/testflight/ios",
        }),
      });
    expect((await put("processing")).status).toBe(201);
    expect((await put("available_to_testers")).status).toBe(200);
    const detail = await getBuildDetail(cloud.db, project.projectId, buildId);
    expect(detail?.submissions[0]?.status).toBe("available_to_testers");
  });
});

describe("artifacts", () => {
  test("upload is verified by size and checksum before it can be downloaded", async () => {
    const buildId = uuidv7();
    await putBuild(buildId);
    const bytes = new TextEncoder().encode("fake ipa bytes");
    const digest = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
    const reserved = await cloud.fetch(`/v1/builds/${buildId}/artifacts`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ kind: "ipa", fileName: "NitroUI.ipa", size: bytes.byteLength, sha256: digest }),
    });
    expect(reserved.status).toBe(201);
    const { artifactId, uploadUrl } = (await reserved.json()) as { artifactId: string; uploadUrl: string };
    const wrong = await cloud.fetch(uploadUrl, {
      method: "PUT",
      headers: { authorization: `Bearer ${project.token}`, "content-length": String(bytes.byteLength) },
      body: new TextEncoder().encode("fake ipa bytez"),
    });
    expect(wrong.status).toBe(400);
    const anonymous = await cloud.fetch(`/artifacts/${artifactId}/download`);
    expect(anonymous.status).toBe(403);
    const upload = await cloud.fetch(uploadUrl, {
      method: "PUT",
      headers: { authorization: `Bearer ${project.token}`, "content-length": String(bytes.byteLength) },
      body: bytes,
    });
    expect(upload.status).toBe(200);
    const row = await cloud.db.prepare(`SELECT status FROM artifacts WHERE id = ?1`).bind(artifactId).first<{ status: string }>();
    expect(row?.status).toBe("complete");
  });
});

describe("ingestion", () => {
  const installId = crypto.randomUUID();
  const sessionA = uuidv7();
  const sessionB = uuidv7();
  const updateB = uuidv7();

  function envelope(events: unknown[]) {
    return {
      schema: 1,
      sdk: { name: "nitro-observe", version: "0.1.0" },
      app: { appId: bundleId, platform: "ios", version: "1.0.0", buildNumber: "7", runtimeFingerprint: fingerprint, channel: "production" },
      device: { osVersion: "26.5" },
      installId,
      sentAt: new Date().toISOString(),
      events,
    };
  }
  const event = (sessionId: string, type: string, extra: Record<string, unknown> = {}) => ({
    eventId: uuidv7(),
    sessionId,
    type,
    at: new Date().toISOString(),
    ...extra,
  });

  async function send(body: unknown, key?: string) {
    return cloud.fetch("/v1/ingest/events", {
      method: "POST",
      headers: { "content-type": "application/json", "x-nitro-ingest-key": key ?? (await ingestKey()) },
      body: JSON.stringify(body),
    });
  }

  test("refuses unknown keys, other apps and oversized batches", async () => {
    expect((await send(envelope([event(sessionA, "ota_ready")]), "nik_unknownkey00000000")).status).toBe(401);
    const other = envelope([event(sessionA, "ota_ready")]);
    other.app.appId = "dev.someone.else";
    expect((await send(other)).status).toBe(403);
    const huge = envelope([event(sessionA, "ota_ready")]);
    (huge as Record<string, unknown>).padding = "x".repeat(70 * 1024);
    expect((await send(huge)).status).toBe(413);
  });

  test("records the funnel, deduplicates a retried batch and never stores the raw install id", async () => {
    // Session A: embedded launch that is offered, downloads and stages B.
    const batch = envelope([
      event(sessionA, "session_started", { bundle: { source: "embedded" } }),
      event(sessionA, "ota_offered", { updateId: updateB }),
      event(sessionA, "ota_staged", { updateId: updateB }),
      // Session B: runs B, which fails before JavaScript registers the root.
      event(sessionB, "ota_executed", { updateId: updateB, attempt: 1 }),
      event(sessionB, "session_started", { at: new Date(Date.now() + 1).toISOString(), bundle: { source: "ota", updateId: updateB } }),
      event(sessionB, "launch_failed", { updateId: updateB }),
      event(sessionB, "ota_rolled_back", { updateId: updateB, detail: "launch-failed" }),
      { eventId: "not-a-uuid", type: "ota_ready" },
    ]);
    const first = await send(batch);
    expect(first.status).toBe(202);
    expect(await first.json()).toEqual({ accepted: 7, duplicates: 0, rejected: 1 });
    const retry = await send(batch);
    expect(await retry.json()).toEqual({ accepted: 0, duplicates: 7, rejected: 1 });

    const funnel = (await funnelsFor(cloud.db, [{ appId: (await appRow()).id, updateId: updateB }]))[updateB]!;
    expect(funnel).toMatchObject({ offered: 1, staged: 1, executed: 1, confirmed: 0, rolledBack: 1, launchFailed: 1, sessions: 1 });
    const metrics = await cloud.db
      .prepare(`SELECT SUM(count) AS n FROM daily_metrics WHERE update_key = ?1`)
      .bind(updateB)
      .first<{ n: number }>();
    expect(metrics?.n).toBe(6);

    const failures = await listLaunchFailures(cloud.db, project.projectId);
    expect(failures.find((row) => row.type === "launch_failed")).toMatchObject({
      update_key: updateB,
      session_bundle: "ota",
      session_update: updateB,
    });
    const sessions = await listSessions(cloud.db, project.projectId);
    expect(sessions.find((row) => row.id === sessionB)).toMatchObject({ failed: 1, bundle_source: "ota" });

    const dump = JSON.stringify([
      (await cloud.db.prepare(`SELECT * FROM events`).all()).results,
      (await cloud.db.prepare(`SELECT * FROM installations`).all()).results,
      (await cloud.db.prepare(`SELECT * FROM app_sessions`).all()).results,
    ]);
    expect(dump).not.toContain(installId);
  });

  test("a confirmed update counts toward adoption", async () => {
    const sessionC = uuidv7();
    const updateC = uuidv7();
    const app = await appRow();
    await cloud.db
      .prepare(
        `INSERT INTO updates (id, app_id, channel, sequence, rollout, runtime_fingerprint, created_at, source)
         VALUES (?1, ?2, 'production', 99, 5, ?3, ?4, 'ship')`,
      )
      .bind(updateC, app.id, fingerprint, new Date().toISOString())
      .run();
    const response = await send(
      envelope([
        event(sessionC, "ota_executed", { updateId: updateC, attempt: 1 }),
        event(sessionC, "session_started", { at: new Date(Date.now() + 2).toISOString(), bundle: { source: "ota", updateId: updateC } }),
        event(sessionC, "ota_ready", { updateId: updateC }),
      ]),
    );
    expect(response.status).toBe(202);
    const detail = await getUpdateDetail(cloud.db, project.projectId, updateC);
    expect(detail?.funnel).toMatchObject({ executed: 1, confirmed: 1, executedAttempts: 1, confirmedAttempts: 1 });
    expect(detail?.adoption).toMatchObject({ active: 1, running: 1 });
  });

  test("duplicate and delayed sessions preserve the most recent launch and its metadata", async () => {
    const id = crypto.randomUUID();
    const installHash = await hashInstallId("test-salt-0123456789abcdef", bundleId, id);
    const readInstall = () => cloud.db.prepare(`SELECT * FROM installations WHERE install_hash = ?1`).bind(installHash).first();
    const now = Date.now();
    const older = { ...envelope([event(uuidv7(), "session_started", {
      at: new Date(now - 2000).toISOString(), bundle: { source: "ota", updateId: updateB },
    })]), installId: id };
    const recent = { ...envelope([event(uuidv7(), "session_started", {
      at: new Date(now).toISOString(), bundle: { source: "embedded" },
    })]), installId: id };
    recent.app.version = "2.0.0";
    expect(await (await send(older)).json()).toMatchObject({ accepted: 1 });
    expect(await (await send(recent)).json()).toMatchObject({ accepted: 1 });
    const snapshot = await readInstall();
    expect(snapshot).toMatchObject({
      last_bundle_source: "embedded", last_update_id: null, app_version: "2.0.0",
      last_session_at: new Date(now).toISOString(),
    });

    expect(await (await send(older)).json()).toEqual({ accepted: 0, duplicates: 1, rejected: 0 });
    expect(await readInstall()).toEqual(snapshot);

    const delayed = { ...older, events: [event(uuidv7(), "session_started", {
      at: new Date(now - 1000).toISOString(), bundle: { source: "ota", updateId: updateB },
    })] };
    expect(await (await send(delayed)).json()).toMatchObject({ accepted: 1 });
    expect(await readInstall()).toMatchObject({
      last_bundle_source: "embedded", last_update_id: null, app_version: "2.0.0",
      last_session_at: new Date(now).toISOString(),
    });
  });

  test("source and ingest key limits apply before the database or body is read", async () => {
    const now = Date.now();
    const key = await ingestKey();
    const env = { DB: cloud.db, ARTIFACTS: cloud.bucket, INSTALL_HASH_SALT: "test-salt-0123456789abcdef" };
    const request = () => new Request("https://cloud.example.test/v1/ingest/events", {
      method: "POST",
      headers: { "cf-connecting-ip": "2001:db8::1", "x-forwarded-for": "192.0.2.1", "x-nitro-ingest-key": key },
      body: "{",
    });
    const blockedIp = {
      async limit({ key }: { key: string }) {
        expect(key).toBe("ip:2001:db8::1");
        return { success: false };
      },
    };
    const blockedKey = {
      async limit(input: { key: string }) {
        expect(input.key).toBe(`key:${key}`);
        return { success: false };
      },
    };
    for (const binding of [{ INGEST_IP_LIMITER: blockedIp }, { INGEST_KEY_LIMITER: blockedKey }]) {
      const incoming = request();
      const response = await ingestEvents({ ...env, ...binding }, incoming, now);
      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("60");
      expect(incoming.bodyUsed).toBe(false);
    }
  });

  test("project quota covers distinct app keys and sources before parsing a batch", async () => {
    const now = Date.now() - 30 * 60_000;
    const minute = Math.floor(now / 60_000);
    const key = await ingestKey();
    const anotherKey = "nik_androidquotatest0001";
    await cloud.db.batch([
      cloud.db.prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at)
        VALUES ('app_quota_android', ?1, 'android', ?2, ?3, ?4)`).bind(project.projectId, bundleId, anotherKey, started()),
      cloud.db.prepare(`INSERT INTO ingest_quotas VALUES (?1, ?2, 299), ('global', ?2, 299)`).bind(project.projectId, minute),
    ]);
    const env = { DB: cloud.db, ARTIFACTS: cloud.bucket, INSTALL_HASH_SALT: "test-salt-0123456789abcdef" };
    const first = await ingestEvents(env, new Request("https://cloud.example.test/v1/ingest/events", {
      method: "POST",
      headers: { "cf-connecting-ip": "192.0.2.20", "x-nitro-ingest-key": key },
      body: JSON.stringify({ ...envelope([event(uuidv7(), "ota_ready", { updateId: updateB })]), installId: crypto.randomUUID() }),
    }), now);
    expect(first.status).toBe(202);
    const blocked = new Request("https://cloud.example.test/v1/ingest/events", {
      method: "POST",
      headers: { "cf-connecting-ip": "192.0.2.21", "x-nitro-ingest-key": anotherKey },
      body: "{",
    });
    expect((await ingestEvents(env, blocked, now)).status).toBe(429);
    expect(blocked.bodyUsed).toBe(false);
    expect(await reserveIngestBatch(cloud.db, project.projectId, now + 60_000)).toBe(true);
  });

  test("the global quota is atomic across projects", async () => {
    const now = Date.now() - 7_200_000;
    const minute = Math.floor(now / 60_000);
    await cloud.db.prepare(`INSERT INTO ingest_quotas VALUES ('global', ?1, 1199)`).bind(minute).run();
    const allowed = await Promise.all([
      reserveIngestBatch(cloud.db, project.projectId, now),
      reserveIngestBatch(cloud.db, "prj_0000000002", now),
    ]);
    expect(allowed.filter(Boolean)).toHaveLength(1);
    const { results } = await cloud.db.prepare(`SELECT scope, batches FROM ingest_quotas WHERE minute = ?1 ORDER BY scope`).bind(minute).all();
    expect(results).toEqual([
      { scope: "global", batches: 1200 },
      { scope: allowed[0] ? project.projectId : "prj_0000000002", batches: 1 },
    ]);
  });

  test("rate limits a flooding install", async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 32; index += 1) {
      statuses.push((await send(envelope([event(uuidv7(), "ota_offered", { updateId: updateB })]))).status);
    }
    expect(statuses).toContain(429);
  });

  async function appRow() {
    return (await cloud.db
      .prepare(`SELECT id FROM apps WHERE bundle_id = ?1 AND platform = 'ios'`)
      .bind(bundleId)
      .first<{ id: string }>())!;
  }
});

describe("updates, links and retention", () => {
  test("an update report is idempotent and starts the channel history", async () => {
    const updateId = uuidv7();
    const body = {
      schema: 1,
      updateId,
      appId: bundleId,
      platform: "ios",
      channel: "production",
      sequence: 1,
      rollout: 5,
      runtimeFingerprint: fingerprint,
      bundle: { sha256: "d".repeat(64), size: 4096 },
      keyId: "ota-test",
      publishedAt: new Date().toISOString(),
    };
    const put = () =>
      cloud.fetch(`/v1/projects/${project.projectId}/updates/${updateId}`, {
        method: "PUT",
        headers: auth(),
        body: JSON.stringify(body),
      });
    expect((await put()).status).toBe(201);
    expect((await put()).status).toBe(200);
    const actions = await cloud.db
      .prepare(`SELECT action, rollout, actor FROM rollout_actions WHERE update_id = ?1`)
      .bind(updateId)
      .all();
    expect(actions.results).toEqual([{ action: "publish", rollout: 5, actor: "nitro-ship" }]);
  });

  test("signed artifact links expire and cannot be forged", async () => {
    const { signedArtifactPath } = await import("../src/api/artifacts.ts");
    const env = { DB: cloud.db, ARTIFACTS: cloud.bucket, INSTALL_HASH_SALT: "test-salt-0123456789abcdef" };
    const artifact = await cloud.db
      .prepare(`SELECT id FROM artifacts WHERE status = 'complete' LIMIT 1`)
      .first<{ id: string }>();
    const path = await signedArtifactPath(env, artifact!.id);
    const ok = await cloud.fetch(path);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("fake ipa bytes");
    const forged = path.replace(/sig=(.)/, (_, first: string) => `sig=${first === "0" ? "1" : "0"}`);
    expect((await cloud.fetch(forged)).status).toBe(403);
    const expired = await signedArtifactPath(env, artifact!.id, Date.now() - 2 * 24 * 60 * 60 * 1000);
    expect((await cloud.fetch(expired)).status).toBe(403);
  });

  test("retention keeps 14 days of detail and 90 days of aggregates", async () => {
    const app = await cloud.db.prepare(`SELECT id FROM apps LIMIT 1`).first<{ id: string }>();
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
    await cloud.db.batch([
      cloud.db
        .prepare(
          `INSERT INTO events (app_id, event_id, session_id, install_hash, type, update_key, occurred_at, received_at)
           VALUES (?1, ?2, ?3, 'h', 'ota_offered', 'none', ?4, ?4)`,
        )
        .bind(app!.id, uuidv7(), uuidv7(), old),
      cloud.db
        .prepare(`INSERT INTO daily_metrics (day, app_id, update_key, type, count) VALUES ('2026-01-01', ?1, 'x', 'ota_ready', 3)`)
        .bind(app!.id),
    ]);
    const before = await cloud.db.prepare(`SELECT COUNT(*) AS n FROM events`).first<{ n: number }>();
    const result = await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket });
    expect(result.events).toBe(1);
    expect(result.metrics).toBeGreaterThanOrEqual(1);
    const after = await cloud.db.prepare(`SELECT COUNT(*) AS n FROM events`).first<{ n: number }>();
    expect(after!.n).toBe(before!.n - 1);
    const recentMetrics = await cloud.db.prepare(`SELECT COUNT(*) AS n FROM daily_metrics`).first<{ n: number }>();
    expect(recentMetrics!.n).toBeGreaterThan(0);
  });
});

test("OAuth consumes state once and only with the initiating browser cookie", async () => {
  const env = {
    DB: cloud.db, ARTIFACTS: cloud.bucket,
    GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-secret", ADMIN_GITHUB_IDS: "879000010",
  };
  const host = "https://cloud.example.test";
  const first = await githubLogin(env, new Request(`${host}/auth/github/login`));
  const second = await githubLogin(env, new Request(`${host}/auth/github/login`));
  const state = new URL(first.headers.get("location")!).searchParams.get("state")!;
  const cookie = first.headers.get("set-cookie")!;
  expect(cookie).toMatch(/^__Host-nc_oauth=[A-Za-z0-9_-]+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);
  expect(cookie).not.toContain(state);
  const callback = `${host}/auth/github/callback?code=test-code&state=${state}`;
  let exchanges = 0;
  const provider = Object.assign(async (input: string | URL | Request) => {
    if (String(input).endsWith("/access_token")) {
      exchanges += 1;
      return Response.json({ access_token: "mock-token" });
    }
    return Response.json({ id: 879000010, login: "tester" });
  }, { preconnect: fetch.preconnect });
  const complete = (cookieHeader = "") => githubCallback(env, new Request(callback, {
    headers: { cookie: cookieHeader },
  }), provider);
  await expect(complete()).rejects.toMatchObject({ status: 400 });
  await expect(complete(second.headers.get("set-cookie")!.split(";")[0])).rejects.toMatchObject({ status: 400 });
  expect(exchanges).toBe(0);
  const results = await Promise.allSettled([complete(cookie.split(";")[0]), complete(cookie.split(";")[0])]);
  const successful = results.find((result): result is PromiseFulfilledResult<Response> => result.status === "fulfilled");
  expect(successful?.value.status).toBe(302);
  expect(successful?.value.headers.getSetCookie()).toEqual([
    expect.stringMatching(/^__Host-nc_session=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1209600; Secure$/),
    "__Host-nc_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
  ]);
  expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  expect(exchanges).toBe(1);
});

test("R2 outages leave a retry record while D1 retention commits", async () => {
  const buildId = uuidv7();
  expect((await putBuild(buildId)).status).toBe(201);
  const app = await cloud.db.prepare(`SELECT id FROM apps WHERE bundle_id = ?1 AND platform = 'ios'`).bind(bundleId).first<{ id: string }>();
  const now = Date.now();
  const old = new Date(now - 16 * 86_400_000).toISOString();
  const expiredAt = new Date(now - 3_600_000).toISOString();
  const object = `builds/${buildId}/expired`;
  await cloud.bucket.put(object, "artifact");
  await cloud.db.batch([
    cloud.db.prepare(`INSERT INTO artifacts (id, build_id, kind, file_name, size, sha256, r2_key, status, created_at, expires_at)
      VALUES ('art_retention_test', ?1, 'ipa', 'test.ipa', 8, ?2, ?3, 'complete', ?4, ?5)`)
      .bind(buildId, "a".repeat(64), object, old, expiredAt),
    cloud.db.prepare(`INSERT INTO app_sessions (id, app_id, install_hash, bundle_source, started_at, received_at)
      VALUES (?1, ?2, 'aged-install', 'embedded', ?3, ?3)`).bind(uuidv7(), app!.id, old),
    cloud.db.prepare(`INSERT INTO events (app_id, event_id, session_id, install_hash, type, update_key, occurred_at, received_at)
      VALUES (?1, ?2, ?3, 'aged-install', 'ota_offered', 'none', ?4, ?4)`).bind(app!.id, uuidv7(), uuidv7(), old),
    cloud.db.prepare(`INSERT INTO daily_metrics VALUES ('2020-01-01', ?1, 'expired', 'ota_ready', 1)`).bind(app!.id),
  ]);
  const unavailable = { async delete() { throw new Error("R2 temporarily offline"); } };
  expect(await applyRetention({ DB: cloud.db, ARTIFACTS: unavailable }, now)).toEqual({
    events: 1, sessions: 1, installations: 1, metrics: 1, artifacts: 1, crashes: 0, crashGroups: 0, sourceMaps: 0,
  });
  expect(await cloud.db.prepare(`SELECT id FROM artifacts WHERE r2_key = ?1`).bind(object).first()).toBeNull();
  expect(await cloud.db.prepare(`SELECT expired_at FROM artifact_deletions WHERE r2_key = ?1`).bind(object).first())
    .toEqual({ expired_at: expiredAt });
  await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket }, now + 60_000);
  expect(await cloud.bucket.head(object)).not.toBeNull();
  await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket }, now + 15 * 60_000);
  expect(await cloud.bucket.head(object)).toBeNull();
  expect(await cloud.db.prepare(`SELECT r2_key FROM artifact_deletions WHERE r2_key = ?1`).bind(object).first()).toBeNull();
});


test("an upload that finishes after retention queues the late object for deletion", async () => {
  const buildId = uuidv7();
  expect((await putBuild(buildId)).status).toBe(201);
  const content = "late artifact";
  const reservation = await cloud.fetch(`/v1/builds/${buildId}/artifacts`, {
    method: "POST",
    headers: auth(),
    body: JSON.stringify({ kind: "ipa", fileName: "late.ipa", size: content.length, sha256: await sha256Hex(content) }),
  });
  expect(reservation.status).toBe(201);
  const { artifactId } = await reservation.json() as { artifactId: string };
  const key = `builds/${buildId}/${artifactId}`;
  const ARTIFACTS: Pick<R2Bucket, "put" | "delete"> = {
    put: (async () => {
      // The upload passed its admission check. Let the reservation expire and the cron finish
      // before simulating R2 committing the request body.
      const expiry = started();
      await cloud.db.prepare(`UPDATE artifacts SET expires_at = ?2 WHERE id = ?1`).bind(artifactId, expiry).run();
      expect((await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket })).artifacts).toBe(1);
      return cloud.bucket.put(key, content);
    }) as R2Bucket["put"],
    delete: cloud.bucket.delete.bind(cloud.bucket),
  };
  const request = new Request("https://cloud.example.test", {
    method: "PUT",
    headers: { ...auth(), "content-length": String(content.length) },
    body: content,
  });
  await expect(uploadArtifact({ DB: cloud.db, ARTIFACTS }, request, artifactId)).rejects.toMatchObject({ status: 404 });
  expect(await cloud.bucket.head(key)).not.toBeNull();
  expect(await cloud.db.prepare(`SELECT r2_key FROM artifact_deletions WHERE r2_key = ?1`).bind(key).first())
    .toEqual({ r2_key: key });
  await applyRetention({ DB: cloud.db, ARTIFACTS: cloud.bucket });
  expect(await cloud.bucket.head(key)).toBeNull();
});
