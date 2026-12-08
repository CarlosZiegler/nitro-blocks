import { utf8 } from "./bytes.ts";
import { uuidv7, uuidV7Pattern } from "./uuid.ts";

export type Platform = "ios" | "android";

export interface LaunchAsset {
  key: "main";
  sha256: string;
  size: number;
  contentType: "application/vnd.hermes.hbc";
  url: string;
}

export interface Rollback {
  to: string;
}

export interface Manifest {
  schema: 1;
  appId: string;
  platform: Platform;
  channel: string;
  runtimeFingerprint: string;
  frameworkId: string;
  hbcVersion: number;
  updateId: string;
  sequence: number;
  createdAt: string;
  expiresAt: string;
  launchAsset: LaunchAsset;
  assets: [];
  rollback?: Rollback;
  metadata: Record<string, unknown>;
}

export interface ManifestInput {
  appId: string;
  platform: Platform;
  channel: string;
  runtimeFingerprint: string;
  frameworkId: string;
  hbcVersion: number;
  updateId?: string;
  sequence: number;
  createdAt?: Date;
  expiresAt: Date;
  launchAsset: { sha256: string; size: number; url: string };
  rollback?: Rollback;
  metadata?: Record<string, unknown>;
}

const hex64 = /^[0-9a-f]{64}$/;
const channelPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const appIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function buildManifest(input: ManifestInput, now = new Date()): {
  manifest: Manifest;
  bytes: Uint8Array;
} {
  const createdAt = (input.createdAt ?? now).toISOString();
  const expiresAt = input.expiresAt.toISOString();
  const manifest: Manifest = {
    schema: 1,
    appId: input.appId,
    platform: input.platform,
    channel: input.channel,
    runtimeFingerprint: input.runtimeFingerprint,
    frameworkId: input.frameworkId,
    hbcVersion: input.hbcVersion,
    updateId: input.updateId ?? uuidv7(now.getTime()),
    sequence: input.sequence,
    createdAt,
    expiresAt,
    launchAsset: {
      key: "main",
      sha256: input.launchAsset.sha256,
      size: input.launchAsset.size,
      contentType: "application/vnd.hermes.hbc",
      url: input.launchAsset.url,
    },
    assets: [],
    metadata: sortRecord(input.metadata ?? {}),
  };
  if (input.rollback) manifest.rollback = { to: input.rollback.to };
  assertManifest(manifest);
  if (Date.parse(expiresAt) <= Date.parse(createdAt)) {
    throw new Error("expiresAt must be later than createdAt.");
  }
  const bytes = manifestBytes(manifest);
  return { manifest, bytes };
}

/** UTF-8 JSON in contract field order, with no extra whitespace. These are the signed bytes. */
export function manifestBytes(manifest: Manifest): Uint8Array {
  const ordered: Record<string, unknown> = {
    schema: manifest.schema,
    appId: manifest.appId,
    platform: manifest.platform,
    channel: manifest.channel,
    runtimeFingerprint: manifest.runtimeFingerprint,
    frameworkId: manifest.frameworkId,
    hbcVersion: manifest.hbcVersion,
    updateId: manifest.updateId,
    sequence: manifest.sequence,
    createdAt: manifest.createdAt,
    expiresAt: manifest.expiresAt,
    launchAsset: {
      key: manifest.launchAsset.key,
      sha256: manifest.launchAsset.sha256,
      size: manifest.launchAsset.size,
      contentType: manifest.launchAsset.contentType,
      url: manifest.launchAsset.url,
    },
    assets: manifest.assets,
  };
  if (manifest.rollback) ordered.rollback = { to: manifest.rollback.to };
  ordered.metadata = manifest.metadata;
  return utf8(JSON.stringify(ordered));
}

export function assertManifest(manifest: Manifest): void {
  if (manifest.schema !== 1) throw new Error("Only manifest schema 1 can be published.");
  if (!appIdPattern.test(manifest.appId)) throw new Error("appId must be a bundle or application id.");
  if (manifest.platform !== "ios" && manifest.platform !== "android") {
    throw new Error("platform must be ios or android.");
  }
  if (!channelPattern.test(manifest.channel)) throw new Error("channel must be a short name.");
  if (!hex64.test(manifest.runtimeFingerprint)) {
    throw new Error("runtimeFingerprint must be 64 hex characters.");
  }
  if (!hex64.test(manifest.frameworkId)) throw new Error("frameworkId must be 64 hex characters.");
  if (!Number.isInteger(manifest.hbcVersion) || manifest.hbcVersion < 0) {
    throw new Error("hbcVersion must be a non-negative integer.");
  }
  if (!uuidV7Pattern.test(manifest.updateId)) throw new Error("updateId must be a UUIDv7.");
  if (!Number.isInteger(manifest.sequence) || manifest.sequence < 1) {
    throw new Error("sequence must be an integer of at least 1.");
  }
  if (!timestampPattern.test(manifest.createdAt) || !timestampPattern.test(manifest.expiresAt)) {
    throw new Error("createdAt and expiresAt must be UTC timestamps with millisecond precision.");
  }
  const asset = manifest.launchAsset;
  if (
    asset.key !== "main" ||
    asset.contentType !== "application/vnd.hermes.hbc" ||
    !hex64.test(asset.sha256) ||
    !Number.isInteger(asset.size) ||
    asset.size < 0 ||
    !isAssetUrl(asset.url)
  ) {
    throw new Error("launchAsset must describe the main Hermes bytecode.");
  }
  if (!Array.isArray(manifest.assets) || manifest.assets.length !== 0) {
    throw new Error("Schema 1 requires assets to be empty. Assets must already be in the binary.");
  }
  if (manifest.rollback && !isRollbackTarget(manifest.rollback.to)) {
    throw new Error('rollback.to must be "embedded" or an update id.');
  }
  if (!isPlainObject(manifest.metadata)) throw new Error("metadata must be an object.");
}

export function isAssetUrl(value: string): boolean {
  if (!value || /[\s\p{Cc}\\]|%(?![0-9a-f]{2})/iu.test(value)) return false;
  const scheme = /^[a-z][a-z0-9+.-]*:/i.exec(value)?.[0];
  if (scheme && !/^https:\/\/[^/?#]/i.test(value)) return false;
  try {
    const url = new URL(value, "https://ota.invalid/");
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isRollbackTarget(value: string): boolean {
  return value === "embedded" || uuidV7Pattern.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sortRecord(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)));
}
