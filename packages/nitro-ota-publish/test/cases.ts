import { readFileSync } from "node:fs";
import { base64UrlToBytes, bytesToBase64Url } from "../src/base64url.ts";
import { sha256Hex, utf8 } from "../src/bytes.ts";
import { runtimeFingerprint } from "../src/descriptor.ts";
import { buildManifest, manifestBytes, type Manifest } from "../src/manifest.ts";
import { signBytes, signingKey, type Envelope, type SigningKey } from "../src/sign.ts";
import type { Verdict } from "../src/verify.ts";

export const testKey = {
  keyId: "test-2026-12",
  publicKeyBase64url: "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k",
  privateKeySeedBase64url: "X_JNZQj2n-uc3AAaDVMIaPJ0UXvb6DthRoaXogSTzoE",
} as const;

export const signingTestKey: SigningKey = signingKey(
  testKey.keyId,
  base64UrlToBytes(testKey.privateKeySeedBase64url),
);

const now = new Date("2026-12-03T12:00:00.000Z");
const launchBytes = utf8("dummy-hbc-v1");
const launchSha = sha256Hex(launchBytes);
const frameworkId = sha256Hex(utf8("nitro-ui-framework-v1"));

export const runtime = runtimeFingerprint({
  schema: 1,
  appId: "dev.example.ota",
  platform: "ios",
  frameworkId,
  hbcVersion: 100,
  sdkVersion: "0.2.1",
});

const trust = { [testKey.keyId]: testKey.publicKeyBase64url };

export interface VectorFile {
  name: string;
  verdict: Verdict;
  context: {
    now: string;
    runtimeFingerprint: string;
    highestSequence: number;
    publicKeys: Record<string, string>;
  };
  envelope: Envelope;
  manifest?: Manifest;
}

function baseInput(overrides: Partial<Parameters<typeof buildManifest>[0]> = {}) {
  return buildManifest({
    appId: "dev.example.ota",
    platform: "ios",
    channel: "production",
    runtimeFingerprint: runtime,
    frameworkId,
    hbcVersion: 100,
    updateId: "019af000-0000-7000-8000-000000000002",
    sequence: 2,
    createdAt: new Date("2026-12-03T00:00:00.000Z"),
    expiresAt: new Date("2027-03-03T00:00:00.000Z"),
    launchAsset: {
      sha256: launchSha,
      size: launchBytes.byteLength,
      url: `https://ota.example.test/v1/blobs/${launchSha}`,
    },
    metadata: { rollout: 100 },
    ...overrides,
  });
}

function context(overrides: Partial<VectorFile["context"]> = {}): VectorFile["context"] {
  return {
    now: now.toISOString(),
    runtimeFingerprint: runtime,
    highestSequence: 1,
    publicKeys: trust,
    ...overrides,
  };
}

function vector(
  name: string,
  verdict: Verdict,
  envelope: Envelope,
  fileContext: VectorFile["context"],
  manifest?: Manifest,
): VectorFile {
  return { name, verdict, context: fileContext, envelope, ...(manifest ? { manifest } : {}) };
}

export function vectors(): VectorFile[] {
  const valid = baseInput();
  const validEnvelope = signBytes(valid.bytes, signingTestKey);
  const expired = baseInput({
    updateId: "019af000-0000-7000-8000-000000000003",
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    expiresAt: new Date("2025-06-01T00:00:00.000Z"),
  });
  const unsupportedBytes = utf8(
    JSON.stringify({ ...JSON.parse(new TextDecoder().decode(valid.bytes)), schema: 2 }),
  );
  const other = signingKey("untrusted-key", new Uint8Array(32).fill(7));
  const tamperedBytes = new Uint8Array(valid.bytes);
  tamperedBytes[tamperedBytes.byteLength - 2] ^= 0x01;
  return [
    vector("valid", "valid", validEnvelope, context(), valid.manifest),
    vector(
      "tampered-manifest",
      "tampered",
      { ...validEnvelope, manifest: bytesToBase64Url(tamperedBytes) },
      context(),
    ),
    vector("wrong-key", "wrong-key", signBytes(valid.bytes, other), context()),
    vector("replay", "replay", validEnvelope, context({ highestSequence: 2 }), valid.manifest),
    vector(
      "wrong-fingerprint",
      "wrong-fingerprint",
      validEnvelope,
      context({ runtimeFingerprint: sha256Hex(utf8("other-runtime")) }),
      valid.manifest,
    ),
    vector(
      "expired",
      "expired",
      signBytes(expired.bytes, signingTestKey),
      context(),
      expired.manifest,
    ),
    vector(
      "unsupported-schema",
      "unsupported-schema",
      signBytes(unsupportedBytes, signingTestKey),
      context(),
    ),
  ];
}

export function committedKey(): typeof testKey {
  return JSON.parse(
    readFileSync(new URL("./fixtures/test-key.json", import.meta.url), "utf8"),
  ) as typeof testKey;
}

export { launchBytes, launchSha, frameworkId, manifestBytes };
