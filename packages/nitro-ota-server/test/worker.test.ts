import { expect, test } from "bun:test";
import { base64UrlToBytes } from "../../nitro-ota-publish/src/base64url.ts";
import { sha256Hex as sha256 } from "../../nitro-ota-publish/src/bytes.ts";
import { buildManifest, manifestBytes } from "../../nitro-ota-publish/src/manifest.ts";
import { signBytes, signingKey } from "../../nitro-ota-publish/src/sign.ts";
import { syntheticHbc } from "../../nitro-ota-publish/src/hbc.ts";
import { utf8 } from "../../nitro-ota-publish/src/bytes.ts";
import { cohortBucket, createMemoryBucket, handle, type Env } from "../src/index.ts";

const publicKey = "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k";
const key = signingKey("test-2026-12", base64UrlToBytes("X_JNZQj2n-uc3AAaDVMIaPJ0UXvb6DthRoaXogSTzoE"));
const frameworkId = sha256(utf8("nitro-ui-framework-v1"));
const fingerprint = "ab".repeat(32);
const appId = "dev.example.ota";
const token = "test-admin-token";

function server(now = new Date("2026-12-03T12:00:00.000Z")) {
  const env: Env = {
    OTA: createMemoryBucket(),
    ADMIN_TOKEN: token,
    TRUSTED_PUBLIC_KEYS: JSON.stringify({ "test-2026-12": publicKey }),
  };
  return {
    env,
    fetch(path: string, init: RequestInit = {}, at = now) {
      const headers = new Headers(init.headers);
      return handle(new Request(`http://127.0.0.1${path}`, { ...init, headers }), env, { now: at });
    },
  };
}

function manifestFor(bytes: Uint8Array, sequence: number, updateId: string, expiresAt = "2027-03-03T00:00:00.000Z") {
  const digest = sha256(bytes);
  return buildManifest({
    appId,
    platform: "ios",
    channel: "production",
    runtimeFingerprint: fingerprint,
    frameworkId,
    hbcVersion: 100,
    updateId,
    sequence,
    createdAt: new Date("2026-12-03T00:00:00.000Z"),
    expiresAt: new Date(expiresAt),
    launchAsset: { sha256: digest, size: bytes.byteLength, url: `https://ota.example.test/v1/blobs/${digest}` },
    metadata: {},
  });
}

async function publish(
  api: ReturnType<typeof server>,
  bytes: Uint8Array,
  sequence: number,
  updateId: string,
  rollout: number,
  ifMatch: string,
  expiresAt?: string,
) {
  const built = manifestFor(bytes, sequence, updateId, expiresAt);
  const envelope = signBytes(built.bytes, key);
  const digest = sha256(bytes);
  const blob = await api.fetch(`/v1/admin/blobs/${digest}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/vnd.hermes.hbc" },
    body: bytes,
  });
  const stored = await api.fetch(`/v1/admin/envelopes/${appId}/ios/${updateId}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(envelope),
  });
  const promoted = await api.fetch(`/v1/admin/channels/${appId}/ios/production/promote`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "if-match": ifMatch },
    body: JSON.stringify({ updateId, rollout, runtimeFingerprint: fingerprint }),
  });
  return { blob, stored, promoted, digest };
}

async function installWhere(predicate: (bucket: number) => boolean): Promise<string> {
  for (let index = 0; index < 400; index += 1) {
    const install = `device-${index}`;
    if (predicate(await cohortBucket(install))) return install;
  }
  throw new Error("Could not find an install id in the requested cohort.");
}

test("publish then fetch respects fingerprint, cohort, cache, and rollback", async () => {
  const api = server();
  const bytecode = syntheticHbc(100, frameworkId, utf8("app-a"));
  const inside = await installWhere((bucket) => bucket < 10);
  const outside = await installWhere((bucket) => bucket >= 10);
  expect((await api.fetch(`/v1/admin/blobs/${"ab".repeat(32)}`, { method: "PUT" })).status).toBe(401);

  const first = await publish(api, bytecode, 1, "019af000-0000-7000-8000-000000000001", 10, "*");
  expect(first.blob.status).toBe(201);
  expect(first.stored.status).toBe(201);
  expect(first.promoted.status).toBe(200);

  const hit = await api.fetch(
    `/v1/${appId}/ios/production/latest?fingerprint=${fingerprint}&install=${inside}`,
  );
  expect(hit.status).toBe(200);
  expect(hit.headers.get("content-type")).toBe("application/json");
  expect(hit.headers.get("cache-control")).toBe("no-cache");
  const envelope = (await hit.json()) as { manifest: string; sig: string; alg: string };
  const manifest = JSON.parse(new TextDecoder().decode(base64UrlToBytes(envelope.manifest))) as {
    sequence: number;
  };
  expect(manifest.sequence).toBe(1);

  expect(
    (await api.fetch(`/v1/${appId}/ios/production/latest?fingerprint=${"cd".repeat(32)}&install=${inside}`))
      .status,
  ).toBe(204);
  expect(
    (await api.fetch(`/v1/${appId}/ios/production/latest?fingerprint=${fingerprint}&install=${outside}`)).status,
  ).toBe(204);

  const blob = await api.fetch(`/v1/blobs/${first.digest}`);
  expect(blob.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...bytecode]);
  expect((await api.fetch(`/v1/blobs/${"11".repeat(32)}`)).headers.get("cache-control")).toBe("no-store");

  const again = await api.fetch(`/v1/admin/blobs/${first.digest}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}` },
    body: bytecode,
  });
  expect(again.status).toBe(200);

  const rollbackBytes = manifestBytes({
    ...manifestFor(bytecode, 2, "019af000-0000-7000-8000-000000000002").manifest,
    rollback: { to: "embedded" },
  });
  const rollbackEnvelope = signBytes(rollbackBytes, key);
  expect(
    (
      await api.fetch(`/v1/admin/envelopes/${appId}/ios/019af000-0000-7000-8000-000000000002`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(rollbackEnvelope),
      })
    ).status,
  ).toBe(201);
  const channel = await api.fetch(`/v1/admin/channels/${appId}/ios/production`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const etag = channel.headers.get("etag")!;
  expect(
    (
      await api.fetch(`/v1/admin/channels/${appId}/ios/production/promote`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "if-match": etag },
        body: JSON.stringify({
          updateId: "019af000-0000-7000-8000-000000000002",
          rollout: 100,
          runtimeFingerprint: fingerprint,
        }),
      })
    ).status,
  ).toBe(200);
  const served = await api.fetch(
    `/v1/${appId}/ios/production/latest?fingerprint=${fingerprint}&install=${outside}`,
  );
  const servedManifest = JSON.parse(
    new TextDecoder().decode(
      base64UrlToBytes(((await served.json()) as { manifest: string }).manifest),
    ),
  ) as { rollback: { to: string }; sequence: number };
  expect(servedManifest.rollback.to).toBe("embedded");
  expect(servedManifest.sequence).toBe(2);
});

test("an expired release is skipped and a lower sequence is rejected", async () => {
  const api = server();
  const bytecode = syntheticHbc(100, frameworkId, utf8("app-b"));
  const published = await publish(
    api,
    bytecode,
    1,
    "019af000-0000-7000-8000-000000000011",
    100,
    "*",
    "2026-12-03T18:00:00.000Z",
  );
  expect(published.promoted.status).toBe(200);
  const later = new Date("2026-12-04T00:00:00.000Z");
  expect(
    (
      await api.fetch(
        `/v1/${appId}/ios/production/latest?fingerprint=${fingerprint}&install=device`,
        {},
        later,
      )
    ).status,
  ).toBe(204);

  const channel = await api.fetch(`/v1/admin/channels/${appId}/ios/production`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const replay = await publish(
    api,
    bytecode,
    1,
    "019af000-0000-7000-8000-000000000012",
    100,
    channel.headers.get("etag")!,
  );
  expect(replay.promoted.status).toBe(409);
});

test("concurrent promote keeps a single channel head", async () => {
  const api = server();
  const bytecode = syntheticHbc(100, frameworkId, utf8("race"));
  const digest = sha256(bytecode);
  expect(
    (
      await api.fetch(`/v1/admin/blobs/${digest}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}` },
        body: bytecode,
      })
    ).status,
  ).toBe(201);
  async function once(updateId: string) {
    const built = manifestFor(bytecode, 1, updateId);
    const envelope = signBytes(built.bytes, key);
    await api.fetch(`/v1/admin/envelopes/${appId}/ios/${updateId}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(envelope),
    });
    return api.fetch(`/v1/admin/channels/${appId}/ios/production/promote`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "if-match": "*" },
      body: JSON.stringify({ updateId, rollout: 100, runtimeFingerprint: fingerprint }),
    });
  }
  const [left, right] = await Promise.all([
    once("019af000-0000-7000-8000-000000000021"),
    once("019af000-0000-7000-8000-000000000022"),
  ]);
  expect([left.status, right.status].sort()).toEqual([200, 412]);
});

test("a tampered envelope and a missing blob are refused", async () => {
  const api = server();
  const bytecode = syntheticHbc(100, frameworkId, utf8("app-c"));
  const built = manifestFor(bytecode, 1, "019af000-0000-7000-8000-000000000031");
  const envelope = signBytes(built.bytes, key);
  envelope.sig = `${envelope.sig.slice(0, -1)}${envelope.sig.endsWith("A") ? "B" : "A"}`;
  expect(
    (
      await api.fetch(`/v1/admin/envelopes/${appId}/ios/${built.manifest.updateId}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(envelope),
      })
    ).status,
  ).toBe(201);
  const refused = await api.fetch(`/v1/admin/channels/${appId}/ios/production/promote`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "if-match": "*" },
    body: JSON.stringify({
      updateId: built.manifest.updateId,
      rollout: 100,
      runtimeFingerprint: fingerprint,
    }),
  });
  expect(refused.status).toBe(400);

  const honest = signBytes(built.bytes, key);
  await api.fetch(`/v1/admin/envelopes/${appId}/ios/019af000-0000-7000-8000-000000000032`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(
      signBytes(
        manifestBytes({ ...built.manifest, updateId: "019af000-0000-7000-8000-000000000032" }),
        key,
      ),
    ),
  });
  const missingBlob = await api.fetch(`/v1/admin/channels/${appId}/ios/production/promote`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "if-match": "*" },
    body: JSON.stringify({
      updateId: "019af000-0000-7000-8000-000000000032",
      rollout: 100,
      runtimeFingerprint: fingerprint,
    }),
  });
  expect(missingBlob.status).toBe(400);
  expect(honest.alg).toBe("ed25519");
});
