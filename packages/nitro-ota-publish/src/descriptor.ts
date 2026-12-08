import { sha256Hex, utf8 } from "./bytes.ts";
import type { Platform } from "./manifest.ts";

export interface NativeModuleDigest {
  name: string;
  sha256: string;
}

/**
 * The native compatibility contract. `runtimeFingerprint` is the SHA-256 of
 * its canonical JSON. The app's JavaScript, build number, and local paths are
 * not part of the hash. `nativeAssets` and `entry` are publish-time checks
 * and are also outside the hash.
 */
export interface RuntimeDescriptor {
  schema: 1;
  appId: string;
  platform: Platform;
  frameworkId: string;
  hbcVersion: number;
  hermesRevision?: string;
  sdkVersion?: string;
  layoutProvider?: string;
  nativeModules?: NativeModuleDigest[];
  /** Present only for the header fallback, so it cannot collide with a full descriptor. */
  source?: "hbc-header";
}

export interface DescriptorFile extends RuntimeDescriptor {
  nativeAssets?: string[];
  entry?: string;
  embedded?: { sha256: string; size: number };
  runtimeFingerprint?: string;
}

const hex64 = /^[0-9a-f]{64}$/;

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export function runtimeFingerprint(descriptor: RuntimeDescriptor): string {
  return sha256Hex(utf8(canonicalJson(fingerprintBody(descriptor))));
}

export function fallbackDescriptor(input: {
  appId: string;
  platform: Platform;
  frameworkId: string;
  hbcVersion: number;
}): RuntimeDescriptor {
  return { schema: 1, source: "hbc-header", ...input };
}

export function parseDescriptor(value: unknown): DescriptorFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The runtime descriptor must be a JSON object.");
  }
  const record = value as Record<string, unknown>;
  if (record.schema !== 1) throw new Error("The runtime descriptor schema must be 1.");
  if (typeof record.appId !== "string" || !record.appId) throw new Error("The descriptor needs an appId.");
  if (record.platform !== "ios" && record.platform !== "android") {
    throw new Error("The descriptor platform must be ios or android.");
  }
  if (typeof record.frameworkId !== "string" || !hex64.test(record.frameworkId)) {
    throw new Error("The descriptor frameworkId must be 64 hex characters.");
  }
  if (typeof record.hbcVersion !== "number" || !Number.isInteger(record.hbcVersion)) {
    throw new Error("The descriptor hbcVersion must be an integer.");
  }
  const descriptor: DescriptorFile = {
    schema: 1,
    appId: record.appId,
    platform: record.platform,
    frameworkId: record.frameworkId,
    hbcVersion: record.hbcVersion,
  };
  if (record.source !== undefined) {
    if (record.source !== "hbc-header") throw new Error("Unknown descriptor source.");
    descriptor.source = "hbc-header";
  }
  for (const field of ["hermesRevision", "sdkVersion", "layoutProvider", "entry"] as const) {
    if (record[field] !== undefined) {
      if (typeof record[field] !== "string" || !record[field]) {
        throw new Error(`The descriptor ${field} must be a string.`);
      }
      descriptor[field] = record[field];
    }
  }
  if (record.nativeModules !== undefined) {
    if (!Array.isArray(record.nativeModules)) throw new Error("nativeModules must be an array.");
    descriptor.nativeModules = record.nativeModules.map((entry) => {
      if (!entry || typeof entry !== "object") throw new Error("Each native module needs a name and sha256.");
      const module = entry as { name?: unknown; sha256?: unknown };
      if (typeof module.name !== "string" || typeof module.sha256 !== "string" || !hex64.test(module.sha256)) {
        throw new Error("Each native module needs a name and a sha256.");
      }
      return { name: module.name, sha256: module.sha256 };
    });
  }
  if (record.nativeAssets !== undefined) {
    if (!Array.isArray(record.nativeAssets) || record.nativeAssets.some((name) => typeof name !== "string")) {
      throw new Error("nativeAssets must be an array of names.");
    }
    descriptor.nativeAssets = record.nativeAssets as string[];
  }
  if (record.embedded !== undefined) {
    const embedded = record.embedded as { sha256?: unknown; size?: unknown };
    if (
      typeof embedded.sha256 !== "string" ||
      !hex64.test(embedded.sha256) ||
      typeof embedded.size !== "number" ||
      !Number.isInteger(embedded.size) ||
      embedded.size < 0
    ) {
      throw new Error("embedded must carry the store bytecode sha256 and size.");
    }
    descriptor.embedded = { sha256: embedded.sha256, size: embedded.size };
  }
  const fingerprint = runtimeFingerprint(descriptor);
  if (record.runtimeFingerprint !== undefined && record.runtimeFingerprint !== fingerprint) {
    throw new Error("The descriptor runtimeFingerprint does not match its canonical bytes.");
  }
  descriptor.runtimeFingerprint = fingerprint;
  return descriptor;
}

function fingerprintBody(descriptor: RuntimeDescriptor): Record<string, unknown> {
  const body: Record<string, unknown> = {
    schema: descriptor.schema,
    appId: descriptor.appId,
    platform: descriptor.platform,
    frameworkId: descriptor.frameworkId,
    hbcVersion: descriptor.hbcVersion,
  };
  if (descriptor.source) body.source = descriptor.source;
  if (descriptor.hermesRevision) body.hermesRevision = descriptor.hermesRevision;
  if (descriptor.sdkVersion) body.sdkVersion = descriptor.sdkVersion;
  if (descriptor.layoutProvider) body.layoutProvider = descriptor.layoutProvider;
  if (descriptor.nativeModules) {
    body.nativeModules = [...descriptor.nativeModules]
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
      .map((entry) => ({ name: entry.name, sha256: entry.sha256 }));
  }
  return body;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, entry]) => [key, sortValue(entry)]),
    );
  }
  return value;
}
