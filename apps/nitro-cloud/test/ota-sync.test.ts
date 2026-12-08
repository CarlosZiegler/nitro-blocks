import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  base64UrlToBytes,
  buildManifest,
  sha256Hex,
  signBytes,
  signingKey,
  syntheticHbc,
  uuidv7,
} from "nitro-ota-publish";
import { createMemoryBucket, handle, type Env as OtaEnv } from "nitro-ota-server";
import { listChannels } from "../src/data/queries.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

// The public fixture key from nitro-ota-server's tests. Never a production key.
const publicKey = "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k";
const key = signingKey("test-2026-12", base64UrlToBytes("X_JNZQj2n-uc3AAaDVMIaPJ0UXvb6DthRoaXogSTzoE"));
const fingerprint = "ab".repeat(32);
const bundleId = "dev.example.ota";
const adminToken = "ota-admin-token-for-tests";

const ota: OtaEnv = {
  OTA: createMemoryBucket(),
  ADMIN_TOKEN: adminToken,
  TRUSTED_PUBLIC_KEYS: JSON.stringify({ "test-2026-12": publicKey }),
};
const otaFetch = (path: string, init: RequestInit = {}) => handle(new Request(`https://ota.example.test${path}`, init), ota);

async function publish(sequence: number, rollout: number, ifMatch: string, rollbackTo?: string) {
  const frameworkId = sha256Hex(new TextEncoder().encode("framework"));
  const bytes = syntheticHbc(100, frameworkId, new TextEncoder().encode(`nitro-cloud-${sequence}`));
  const digest = sha256Hex(bytes);
  const updateId = uuidv7();
  const built = buildManifest({
    appId: bundleId,
    platform: "ios",
    channel: "production",
    runtimeFingerprint: fingerprint,
    frameworkId,
    hbcVersion: 100,
    updateId,
    sequence,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    launchAsset: { sha256: digest, size: bytes.byteLength, url: `https://ota.example.test/v1/blobs/${digest}` },
    rollback: rollbackTo ? { to: rollbackTo } : undefined,
    metadata: {},
  });
  const admin = { authorization: `Bearer ${adminToken}` };
  await otaFetch(`/v1/admin/blobs/${digest}`, { method: "PUT", headers: admin, body: bytes as unknown as BodyInit });
  await otaFetch(`/v1/admin/envelopes/${bundleId}/ios/${updateId}`, {
    method: "PUT",
    headers: admin,
    body: JSON.stringify(signBytes(built.bytes, key)),
  });
  const promoted = await otaFetch(`/v1/admin/channels/${bundleId}/ios/production/promote`, {
    method: "POST",
    headers: { ...admin, "if-match": ifMatch, "content-type": "application/json" },
    body: JSON.stringify({ updateId, rollout, runtimeFingerprint: fingerprint }),
  });
  expect(promoted.status).toBe(200);
  return { updateId, etag: promoted.headers.get("etag")!, digest };
}

let cloud: TestCloud;
let project: Awaited<ReturnType<typeof seedProject>>;
let appId: string;

beforeAll(async () => {
  cloud = await startCloud({
    bindings: { OTA_ADMIN_TOKEN: adminToken, OTA_ADMIN_ORIGINS: "https://ota.example.test" },
    // Outbound requests from the Cloud Worker reach the real OTA server logic in this process.
    outbound: async (request) => {
      const response = await handle(new Request(request.url, request), ota);
      return new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers });
    },
  });
  project = await seedProject(cloud.db, "0000000009");
  appId = "app_0000000009";
  await cloud.db
    .prepare(
      `INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, ota_server, ota_channels, created_at)
       VALUES (?1, ?2, 'ios', ?3, 'nik_0000000009abcdef', 'https://ota.example.test', '["production","staging"]', ?4)`,
    )
    .bind(appId, project.projectId, bundleId, new Date().toISOString())
    .run();
}, setupTimeout);
afterAll(() => cloud?.dispose());

async function runSync() {
  const worker = (await cloud.mf.getWorker()) as unknown as {
    scheduled(options: { cron: string }): Promise<{ outcome: string }>;
  };
  return (await worker.scheduled({ cron: "*/15 * * * *" })).outcome;
}

describe("OTA channel sync", () => {
  test("indexes releases, rollout and rollback from the OTA server idempotently", async () => {
    const a = await publish(1, 100, "*");
    const b = await publish(2, 5, a.etag);
    const rollback = await publish(3, 100, b.etag, "embedded");

    const outcome = await import("../src/api/ota-sync.ts").then(({ syncAll }) =>
      syncAll(
        { DB: cloud.db, ARTIFACTS: cloud.bucket, OTA_ADMIN_TOKEN: adminToken, OTA_ADMIN_ORIGINS: "https://ota.example.test" },
        (input, init) => otaFetch(new URL(String(input)).pathname, init as RequestInit),
      ),
    );
    expect(outcome).toEqual([
      { appId, channel: "production", added: 3, sequence: 3 },
      { appId, channel: "staging", added: 0, sequence: 0 },
    ]);
    // A second pass finds nothing new.
    const again = await import("../src/api/ota-sync.ts").then(({ syncAll }) =>
      syncAll(
        { DB: cloud.db, ARTIFACTS: cloud.bucket, OTA_ADMIN_TOKEN: adminToken, OTA_ADMIN_ORIGINS: "https://ota.example.test" },
        (input, init) => otaFetch(new URL(String(input)).pathname, init as RequestInit),
      ),
    );
    expect(again[0]?.added).toBe(0);

    const view = await listChannels(cloud.db, project.projectId);
    const byId = Object.fromEntries(view.updates.map((update) => [update.id, update]));
    expect(byId[a.updateId]).toMatchObject({ sequence: 1, rollout: 100, bundle_sha256: a.digest, key_id: "test-2026-12" });
    expect(byId[b.updateId]).toMatchObject({ sequence: 2, rollout: 5 });
    expect(byId[rollback.updateId]).toMatchObject({ sequence: 3, rollback_to: "embedded" });
    expect(view.states.find((state) => state.channel === "production")).toMatchObject({ sequence: 3, error: null });
    expect(view.actions.filter((action) => action.action === "observed").length).toBe(3);
  });

  test("the cron trigger runs retention and sync through the Worker's own fetch", async () => {
    await publish(4, 50, (await (await otaFetch(`/v1/admin/channels/${bundleId}/ios/production`, {
      headers: { authorization: `Bearer ${adminToken}` },
    })).json() as { etag: string }).etag);
    expect(await runSync()).toBe("ok");
    // The scheduled handler is asynchronous (waitUntil); poll until the new sequence is indexed.
    let sequence = 0;
    for (let attempt = 0; attempt < 50 && sequence !== 4; attempt += 1) {
      await Bun.sleep(100);
      sequence =
        (await cloud.db
          .prepare(`SELECT sequence FROM channel_states WHERE app_id = ?1 AND channel = 'production'`)
          .bind(appId)
          .first<{ sequence: number }>())?.sequence ?? 0;
    }
    expect(sequence).toBe(4);
  });

  test("sync does not send its credential to an origin selected only in project settings", async () => {
    const { syncChannel } = await import("../src/api/ota-sync.ts");
    let requests = 0;
    const result = await syncChannel(
      { DB: cloud.db, ARTIFACTS: cloud.bucket, OTA_ADMIN_TOKEN: adminToken, OTA_ADMIN_ORIGINS: "https://ota.example.test" },
      { id: appId, bundle_id: bundleId, platform: "ios", ota_server: "https://unapproved.example.test" },
      "unapproved",
      async () => {
        requests += 1;
        return new Response(null, { status: 404 });
      },
    );
    expect(requests).toBe(0);
    expect(result.error).toContain("OTA_ADMIN_ORIGINS");
  });

  test("a wrong admin token is reported on the channel, not thrown", async () => {
    const { syncChannel } = await import("../src/api/ota-sync.ts");
    const result = await syncChannel(
      { DB: cloud.db, ARTIFACTS: cloud.bucket, OTA_ADMIN_TOKEN: "wrong", OTA_ADMIN_ORIGINS: "https://ota.example.test" },
      { id: appId, bundle_id: bundleId, platform: "ios", ota_server: "https://ota.example.test" },
      "production",
      (input, init) => otaFetch(new URL(String(input)).pathname, init as RequestInit),
    );
    expect(result.error).toBe("The OTA server answered 401.");
    const state = await cloud.db
      .prepare(`SELECT sequence, error FROM channel_states WHERE app_id = ?1 AND channel = 'production'`)
      .bind(appId)
      .first<{ sequence: number; error: string }>();
    expect(state).toEqual({ sequence: 4, error: "The OTA server answered 401." });
  });
});
