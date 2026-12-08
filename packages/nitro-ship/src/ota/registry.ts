import { mkdir, readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import {
  fallbackDescriptor,
  findFrameworkId,
  hbcSha256,
  parseDescriptor,
  readHbcVersion,
  runtimeFingerprint,
  type DescriptorFile,
  type NativeModuleDigest,
} from "nitro-ota-publish";
import { ShipError, hasErrorCode } from "../core/errors.ts";
import { writeAtomic } from "../core/files.ts";
import type { BuildResult, Context, Platform } from "../core/types.ts";
import { readZipEntries, isAndroidBytecode, isIosBytecode, type ZipEntry } from "./zip.ts";

export interface StoreBuildRecord {
  schema: 1;
  appId: string;
  platform: Platform;
  profile: string;
  version: string;
  buildNumber: string;
  artifactPath: string;
  frameworkId: string;
  hbcVersion: number;
  runtimeFingerprint: string;
  /** `hbc-header` is the fallback scan. It does not collide with a later full descriptor. */
  descriptorSource: "descriptor" | "hbc-header";
  embeddedSha256: string;
  embeddedSize: number;
  nativeAssets?: string[];
  nativeModules?: NativeModuleDigest[];
  entry?: string;
  hermesRevision?: string;
  sdkVersion?: string;
  layoutProvider?: string;
  /** The Nitro Cloud build id of the run that produced this artifact, when reporting is on. */
  buildId?: string;
  recordedAt: string;
}

interface RegistryFile {
  schema: 1;
  builds: StoreBuildRecord[];
}

/**
 * Record a store build when its bytecode or a descriptor can be read.
 * Prefer the runtime descriptor packaged alongside the bytecode and verify
 * the bytecode against any version and digest information it carries.
 *
 * When the artifact and sidecars lack a descriptor, compute a legacy fingerprint
 * from an unambiguous Static Hermes id found in the bytecode.
 */
export async function recordStoreBuild(
  ctx: Context,
  artifact: BuildResult,
  buildId?: string,
): Promise<StoreBuildRecord | undefined> {
  if (ctx.dryRun) return undefined;
  const found = await inspectStoreBuild(ctx, artifact);
  if (!found) return undefined;
  const inspected = buildId ? { ...found, buildId } : found;
  const registry = await readRegistry(ctx);
  const builds = registry.builds.filter(
    (entry) =>
      entry.platform !== inspected.platform || entry.runtimeFingerprint !== inspected.runtimeFingerprint,
  );
  builds.push(inspected);
  await mkdir(join(ctx.root, ".nitro-ship", "ota-registry"), { recursive: true, mode: 0o700 });
  await writeAtomic(registryPath(ctx), `${JSON.stringify({ schema: 1, builds }, null, 2)}\n`, 0o600);
  return inspected;
}

/** The recorded store build for an artifact path, used to link a later submit to its build. */
export async function findRecordedBuild(ctx: Context, artifactPath: string): Promise<StoreBuildRecord | undefined> {
  try {
    return (await readRegistry(ctx)).builds.find((entry) => entry.artifactPath === artifactPath);
  } catch {
    return undefined;
  }
}

export async function loadTargetBuild(
  ctx: Context,
  platform: Platform,
  fingerprint?: string,
): Promise<StoreBuildRecord> {
  const builds = (await readRegistry(ctx)).builds.filter((entry) => entry.platform === platform);
  const selected = fingerprint
    ? builds.find((entry) => entry.runtimeFingerprint === fingerprint)
    : [...builds].sort((left, right) => (left.recordedAt < right.recordedAt ? 1 : -1))[0];
  if (!selected) {
    throw new ShipError(
      "OTA",
      fingerprint
        ? `No ${platform} store build recorded for runtime fingerprint ${fingerprint}.`
        : `No ${platform} store build recorded for profile ${ctx.profileName}. Run build or release first.`,
    );
  }
  return selected;
}

export async function readRuntimeDescriptor(
  root: string,
  platform: Platform,
  artifactPath: string,
  explicit?: string,
): Promise<DescriptorFile | undefined> {
  const candidates = explicit
    ? [explicit]
    : [
        `${artifactPath}.ota.json`,
        join(root, "build", "nitro-ota", `${platform}.json`),
        join(root, ".nitro-ship", "runtime", `${platform}.json`),
      ];
  for (const path of candidates) {
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) {
        if (explicit) throw new ShipError("OTA", `Cannot read the runtime descriptor at ${path}.`);
        continue;
      }
      throw new ShipError("OTA", `Cannot read the runtime descriptor at ${path}.`, { cause: error });
    }
    try {
      return parseDescriptor(JSON.parse(text));
    } catch (error) {
      throw new ShipError(
        "OTA",
        `The runtime descriptor at ${path} is not a schema 1 descriptor. ${
          error instanceof Error ? error.message : ""
        }`.trim(),
        { cause: error },
      );
    }
  }
  return undefined;
}

export async function readStoreBytecode(
  artifactPath: string,
  platform: Platform,
): Promise<Uint8Array | undefined> {
  const isBytecode = platform === "ios" ? isIosBytecode : isAndroidBytecode;
  return (await readArtifactEntries(artifactPath, isBytecode))[0]?.data;
}

async function readArtifactEntries(
  artifactPath: string,
  accept: (name: string) => boolean,
): Promise<ZipEntry[]> {
  let bytes: Buffer;
  try {
    bytes = await readFile(artifactPath);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return [];
    throw new ShipError("OTA", `Cannot read ${artifactPath}.`, { cause: error });
  }
  if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) return [];
  try {
    return readZipEntries(bytes, accept);
  } catch (error) {
    throw new ShipError(
      "OTA",
      `Cannot read the OTA resources from ${artifactPath}. ${
        error instanceof Error ? error.message : ""
      }`.trim(),
      { cause: error },
    );
  }
}

function parsePackagedDescriptor(entry: ZipEntry, artifactPath: string): DescriptorFile {
  try {
    const resource = JSON.parse(Buffer.from(entry.data).toString("utf8"));
    return parseDescriptor({
      ...resource.descriptor,
      runtimeFingerprint: resource.runtimeFingerprint,
      entry: resource.entry,
      embedded: resource.embedded,
      nativeAssets: resource.nativeAssets,
    });
  } catch (error) {
    throw new ShipError(
      "OTA",
      `Cannot read ${entry.name} from ${artifactPath}. ${error instanceof Error ? error.message : ""}`.trim(),
      { cause: error },
    );
  }
}

export function applicationId(ctx: Context, platform: Platform): string {
  const id = platform === "ios" ? ctx.ios?.bundleIdentifier : ctx.android?.applicationId;
  if (!id) throw new ShipError("CONFIG", `Add ${platform} configuration before publishing an update.`);
  return id;
}

async function inspectStoreBuild(ctx: Context, artifact: BuildResult): Promise<StoreBuildRecord | undefined> {
  const platform = artifact.platform;
  const isBytecode = platform === "ios" ? isIosBytecode : isAndroidBytecode;
  const entries = await readArtifactEntries(
    artifact.artifactPath,
    (name) => isBytecode(name) || name.endsWith("/nitro-ota.json"),
  );
  const bundle = entries.find((entry) => isBytecode(entry.name));
  const embedded = bundle?.data;
  const resource = bundle && entries.find(
    (entry) => entry.name === posix.join(posix.dirname(bundle.name), "nitro-ota.json"),
  );
  const descriptor = resource
    ? parsePackagedDescriptor(resource, artifact.artifactPath)
    : await readRuntimeDescriptor(ctx.root, platform, artifact.artifactPath);
  if (!descriptor && !embedded) return undefined;
  const appId = applicationId(ctx, platform);
  if (descriptor && descriptor.platform !== platform) {
    throw new ShipError("OTA", `The runtime descriptor platform is ${descriptor.platform}, not ${platform}.`);
  }
  if (descriptor && descriptor.appId !== appId) {
    throw new ShipError(
      "OTA",
      `The runtime descriptor appId ${descriptor.appId} does not match ${appId}.`,
    );
  }
  if (descriptor && embedded) {
    const version = readHbcVersion(embedded);
    if (version !== descriptor.hbcVersion) {
      throw new ShipError(
        "OTA",
        `The store bytecode hbcVersion ${version} does not match the runtime descriptor ${descriptor.hbcVersion}.`,
      );
    }
  }
  const identity = descriptor ?? fallbackFromBytecode(appId, platform, embedded!);
  const hash = embedded ? hbcSha256(embedded) : descriptor?.embedded;
  if (!hash) return undefined;
  if (
    descriptor?.embedded &&
    (descriptor.embedded.sha256 !== hash.sha256 || descriptor.embedded.size !== hash.size)
  ) {
    throw new ShipError(
      "OTA",
      `The runtime descriptor embedded sha256 does not match the bytecode in ${artifact.artifactPath}.`,
    );
  }
  return {
    schema: 1,
    appId,
    platform,
    profile: ctx.profileName,
    version: artifact.version,
    buildNumber: artifact.buildNumber,
    artifactPath: artifact.artifactPath,
    frameworkId: identity.frameworkId,
    hbcVersion: identity.hbcVersion,
    runtimeFingerprint: runtimeFingerprint(identity),
    descriptorSource: identity.source === "hbc-header" ? "hbc-header" : "descriptor",
    embeddedSha256: hash.sha256,
    embeddedSize: hash.size,
    nativeAssets: descriptor?.nativeAssets,
    nativeModules: identity.nativeModules,
    entry: descriptor?.entry,
    hermesRevision: identity.hermesRevision,
    sdkVersion: identity.sdkVersion,
    layoutProvider: identity.layoutProvider,
    recordedAt: new Date().toISOString(),
  };
}

function fallbackFromBytecode(appId: string, platform: Platform, bytes: Uint8Array): DescriptorFile {
  const hbcVersion = readHbcVersion(bytes);
  const frameworkId = findFrameworkId(bytes);
  if (!frameworkId) {
    throw new ShipError(
      "OTA",
      "The store bytecode has no unambiguous Static Hermes framework id. Rebuild with the NitroUI OTA runtime descriptor.",
    );
  }
  return fallbackDescriptor({ appId, platform, frameworkId, hbcVersion });
}

async function readRegistry(ctx: Context): Promise<RegistryFile> {
  try {
    const parsed: unknown = JSON.parse(await readFile(registryPath(ctx), "utf8"));
    if (!isRegistry(parsed)) throw new Error("schema");
    return parsed;
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return { schema: 1, builds: [] };
    throw new ShipError(
      "OTA",
      `Cannot read the OTA build registry at ${registryPath(ctx)}. Rebuild the store artifact to replace it.`,
      { cause: error },
    );
  }
}

function isRegistry(value: unknown): value is RegistryFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<RegistryFile>;
  return record.schema === 1 && Array.isArray(record.builds);
}

function registryPath(ctx: Context): string {
  return join(ctx.root, ".nitro-ship", "ota-registry", `${ctx.profileName}.json`);
}
