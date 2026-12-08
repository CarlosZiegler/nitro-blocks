import { base64UrlToBytes } from "./base64url.ts";
import { isAssetUrl, type Manifest, type Platform } from "./manifest.ts";
import { verifyBytes, type Envelope } from "./sign.ts";
import { uuidV7Pattern } from "./uuid.ts";

export const verdicts = [
  "valid",
  "tampered",
  "wrong-key",
  "replay",
  "wrong-fingerprint",
  "expired",
  "unsupported-schema",
  "malformed",
] as const;

export type Verdict = (typeof verdicts)[number];

export interface VerifyContext {
  /** keyId → raw 32-byte Ed25519 public key, base64url. */
  publicKeys: Record<string, string>;
  now: Date;
  runtimeFingerprint: string;
  /** Highest sequence already accepted for this app, platform, and channel. Use 0 when none. */
  highestSequence: number;
  appId?: string;
  platform?: Platform;
  channel?: string;
}

export interface VerifyResult {
  verdict: Verdict;
  manifest?: Manifest;
}

const hex64 = /^[0-9a-f]{64}$/;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Decode `manifest`, verify `sig` over those exact bytes, then parse JSON.
 * Callers must not re-serialize the manifest before verification.
 */
export function verifyEnvelope(envelope: Envelope, context: VerifyContext): VerifyResult {
  if (envelope.alg !== "ed25519" || typeof envelope.keyId !== "string" || !envelope.keyId) {
    return { verdict: "malformed" };
  }
  const trusted = context.publicKeys[envelope.keyId];
  if (trusted === undefined) return { verdict: "wrong-key" };

  let manifestBytes: Uint8Array;
  let signature: Uint8Array;
  let publicKey: Uint8Array;
  try {
    manifestBytes = base64UrlToBytes(envelope.manifest);
    signature = base64UrlToBytes(envelope.sig);
    publicKey = base64UrlToBytes(trusted);
  } catch {
    return { verdict: "malformed" };
  }
  if (!verifyBytes(manifestBytes, signature, publicKey)) return { verdict: "tampered" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(manifestBytes));
  } catch {
    return { verdict: "malformed" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { verdict: "malformed" };
  const record = parsed as Record<string, unknown>;
  if (record.schema !== 1) return { verdict: "unsupported-schema" };
  const manifest = readManifest(record);
  if (!manifest) return { verdict: "malformed" };
  if (Date.parse(manifest.expiresAt) <= context.now.getTime()) return { verdict: "expired" };
  if (manifest.runtimeFingerprint !== context.runtimeFingerprint) return { verdict: "wrong-fingerprint" };
  if (
    (context.appId !== undefined && manifest.appId !== context.appId) ||
    (context.platform !== undefined && manifest.platform !== context.platform) ||
    (context.channel !== undefined && manifest.channel !== context.channel)
  ) {
    return { verdict: "malformed" };
  }
  if (manifest.sequence <= context.highestSequence) return { verdict: "replay" };
  return { verdict: "valid", manifest };
}

function readManifest(record: Record<string, unknown>): Manifest | undefined {
  const launch = record.launchAsset;
  const metadata = record.metadata;
  const assets = record.assets;
  if (!launch || typeof launch !== "object" || Array.isArray(launch)) return undefined;
  const asset = launch as Record<string, unknown>;
  if (
    typeof record.appId !== "string" ||
    (record.platform !== "ios" && record.platform !== "android") ||
    typeof record.channel !== "string" ||
    typeof record.runtimeFingerprint !== "string" ||
    !hex64.test(record.runtimeFingerprint) ||
    typeof record.frameworkId !== "string" ||
    !hex64.test(record.frameworkId) ||
    typeof record.hbcVersion !== "number" ||
    !Number.isInteger(record.hbcVersion) ||
    typeof record.updateId !== "string" ||
    !uuidV7Pattern.test(record.updateId) ||
    typeof record.sequence !== "number" ||
    !Number.isInteger(record.sequence) ||
    record.sequence < 1 ||
    typeof record.createdAt !== "string" ||
    !timestampPattern.test(record.createdAt) ||
    typeof record.expiresAt !== "string" ||
    !timestampPattern.test(record.expiresAt) ||
    asset.key !== "main" ||
    asset.contentType !== "application/vnd.hermes.hbc" ||
    typeof asset.sha256 !== "string" ||
    !hex64.test(asset.sha256) ||
    typeof asset.size !== "number" ||
    !Number.isInteger(asset.size) ||
    asset.size < 0 ||
    typeof asset.url !== "string" ||
    !isAssetUrl(asset.url) ||
    !Array.isArray(assets) ||
    assets.length !== 0 ||
    !metadata ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    return undefined;
  }
  const manifest: Manifest = {
    schema: 1,
    appId: record.appId,
    platform: record.platform,
    channel: record.channel,
    runtimeFingerprint: record.runtimeFingerprint,
    frameworkId: record.frameworkId,
    hbcVersion: record.hbcVersion,
    updateId: record.updateId,
    sequence: record.sequence,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    launchAsset: {
      key: "main",
      sha256: asset.sha256,
      size: asset.size,
      contentType: "application/vnd.hermes.hbc",
      url: asset.url,
    },
    assets: [],
    metadata: metadata as Record<string, unknown>,
  };
  if (record.rollback !== undefined) {
    if (!record.rollback || typeof record.rollback !== "object" || Array.isArray(record.rollback)) {
      return undefined;
    }
    const to = (record.rollback as { to?: unknown }).to;
    if (typeof to !== "string" || (to !== "embedded" && !uuidV7Pattern.test(to))) return undefined;
    manifest.rollback = { to };
  }
  return manifest;
}
