import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { hbcSha256, type NativeModuleDigest } from "nitro-ota-publish";
import { prepareReleaseNotes } from "./changelog.ts";
import type { CliArgs } from "../core/args.ts";
import { ShipError } from "../core/errors.ts";
import type { Redactor } from "../core/redaction.ts";
import type { Context, Platform } from "../core/types.ts";
import { defaultBundler, readBundleSettings, type BytecodeBundler } from "./bundle.ts";
import {
  bytecodeLaunch,
  launchAssetForRollback,
  publishRelease,
  serverOrigin,
  signingKeyFor,
  type FetchLike,
  type LaunchAssetRef,
} from "./client.ts";
import {
  applicationId,
  loadTargetBuild,
  readRuntimeDescriptor,
  readStoreBytecode,
  type StoreBuildRecord,
} from "./registry.ts";

export interface UpdateRuntime {
  env: NodeJS.ProcessEnv;
  bundle?: BytecodeBundler;
  fetchImpl?: FetchLike;
  /** Fetch used for Nitro Cloud reports. Tests replace it. */
  cloudFetch?: FetchLike;
  redactor?: Redactor;
}

export interface UpdateReport {
  platform: Platform;
  appId: string;
  channel: string;
  rollout: number;
  dryRun: boolean;
  target: {
    version: string;
    buildNumber: string;
    artifactPath: string;
    frameworkId: string;
    hbcVersion: number;
    runtimeFingerprint: string;
    descriptorSource: StoreBuildRecord["descriptorSource"];
  };
  bundle: {
    frameworkId: string;
    hbcVersion: number;
    sha256: string;
    size: number;
    referencedAssets: string[];
    missingAssets: string[];
    /** False when the store record has no native asset inventory. Those names are unchecked. */
    assetsChecked: boolean;
  };
  nativeChanges: string[];
  compatible: boolean;
  releaseNotes: Record<string, unknown>;
  rollback?: string;
  sequence?: number;
  updateId?: string;
  uploaded: boolean;
}

export async function publishUpdate(
  args: CliArgs,
  ctx: Context,
  platforms: Platform[],
  runtime: UpdateRuntime,
): Promise<UpdateReport | UpdateReport[]> {
  if (args.channel === undefined || args.rollout === undefined) {
    throw new ShipError("USAGE", "update requires --channel and --rollout.");
  }
  const reports: UpdateReport[] = [];
  for (const platform of platforms) {
    reports.push(await publishPlatform(args, ctx, platform, runtime));
  }
  return reports.length === 1 ? reports[0]! : reports;
}

async function publishPlatform(
  args: CliArgs,
  ctx: Context,
  platform: Platform,
  runtime: UpdateRuntime,
): Promise<UpdateReport> {
  const channel = args.channel!;
  const rollout = args.rollout!;
  const target = await loadTargetBuild(ctx, platform, args.fingerprint);
  const appId = applicationId(ctx, platform);
  if (target.appId !== appId) {
    throw new ShipError("OTA", `The recorded store build appId ${target.appId} does not match ${appId}.`);
  }
  const releaseNotes = await prepareReleaseNotes(ctx.root, args, {
    rollout, version: target.version, buildNumber: target.buildNumber,
  });
  ctx.log.step(`Update ${platform} on ${channel} (${rollout}%)`);
  const settings = await readBundleSettings(ctx.root, args.entry ?? ctx.config.ota?.entry ?? target.entry);
  const bundled = await (runtime.bundle ?? defaultBundler()).bundle({
    root: ctx.root,
    entry: settings.entry,
    platform,
    workDir: ctx.workDir,
    reactCompiler: settings.reactCompiler,
  });
  const descriptor = await readRuntimeDescriptor(ctx.root, platform, target.artifactPath, args.descriptor);
  const nativeChanges = descriptor ? changedNativeFields(target, descriptor) : [];
  const assetsChecked = target.nativeAssets !== undefined;
  const missingAssets = assetsChecked
    ? bundled.referencedAssets.filter((name) => !target.nativeAssets!.includes(name))
    : [];
  const problems: string[] = [];
  if (bundled.frameworkId !== target.frameworkId) {
    problems.push(`frameworkId ${bundled.frameworkId} does not match the store build ${target.frameworkId}`);
  }
  if (bundled.hbcVersion !== target.hbcVersion) {
    problems.push(`hbcVersion ${bundled.hbcVersion} does not match the store build ${target.hbcVersion}`);
  }
  if (nativeChanges.length > 0) {
    problems.push(`runtime fingerprint changed (${nativeChanges.join(", ")})`);
  }
  for (const name of missingAssets) {
    problems.push(`asset ${name} is not in the store build's native assets`);
  }
  if (problems.length > 0) {
    throw new ShipError("OTA", `Refusing to publish. ${problems.join("; ")}.`);
  }
  if (!assetsChecked && bundled.referencedAssets.length > 0) {
    ctx.log.info(
      `Native asset inventory is absent, so these names are unchecked: ${bundled.referencedAssets.join(", ")}.`,
    );
  }
  const hash = hbcSha256(bundled.bytes);
  const report: UpdateReport = {
    platform,
    appId,
    channel,
    rollout,
    dryRun: ctx.dryRun,
    target: {
      version: target.version,
      buildNumber: target.buildNumber,
      artifactPath: target.artifactPath,
      frameworkId: target.frameworkId,
      hbcVersion: target.hbcVersion,
      runtimeFingerprint: target.runtimeFingerprint,
      descriptorSource: target.descriptorSource,
    },
    bundle: {
      frameworkId: bundled.frameworkId,
      hbcVersion: bundled.hbcVersion,
      sha256: hash.sha256,
      size: hash.size,
      referencedAssets: bundled.referencedAssets,
      missingAssets,
      assetsChecked,
    },
    nativeChanges,
    compatible: true,
    releaseNotes: releaseNotes.preview,
    rollback: args.rollback,
    uploaded: false,
  };
  ctx.log.info(
    `${platform} frameworkId ${target.frameworkId} fingerprint ${target.runtimeFingerprint} bytecode ${hash.sha256}`,
  );
  if (ctx.dryRun) {
    if (args.changelogFromGit && !args.changelog && !args.rollback) {
      report.releaseNotes = await releaseNotes.forPrevious();
      ctx.log.info(`Preview release notes from local Git history\n${JSON.stringify(report.releaseNotes, null, 2)}`);
    }
    ctx.log.info("Dry run: bytecode compared, nothing uploaded.");
    return report;
  }

  const server = serverOrigin(args.server ?? ctx.config.ota?.server ?? runtime.env.NITRO_OTA_SERVER);
  const token = runtime.env.NITRO_OTA_ADMIN_TOKEN;
  if (!token) throw new ShipError("OTA", "Set NITRO_OTA_ADMIN_TOKEN. The update server rejects publishes without it.");
  runtime.redactor?.add(token);
  const key = await signingKeyFor({
    appId,
    keyId: args.keyId ?? ctx.config.ota?.keyId,
    env: runtime.env,
    redactor: runtime.redactor,
  });
  const days = args.expiresIn ?? ctx.config.ota?.expiresInDays ?? 90;
  const now = new Date();
  const launch = await resolveLaunch(args, ctx, platform, target, bundled.bytes, {
    server,
    token,
    fetchImpl: runtime.fetchImpl ?? fetch,
  });
  const published = await publishRelease({
    server,
    token,
    appId,
    platform,
    channel,
    runtimeFingerprint: target.runtimeFingerprint,
    frameworkId: target.frameworkId,
    hbcVersion: target.hbcVersion,
    rollout,
    launch,
    rollback: args.rollback ? { to: args.rollback } : undefined,
    expiresAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
    metadata: async (previous) => {
      report.releaseNotes = await releaseNotes.forPrevious(previous);
      return report.releaseNotes;
    },
    key,
    fetchImpl: runtime.fetchImpl ?? fetch,
    now,
  });
  report.sequence = published.sequence;
  report.updateId = published.updateId;
  report.uploaded = true;
  ctx.log.success(`Published ${platform} ${channel} sequence ${published.sequence} (update ID: ${published.updateId}).`);
  return report;
}

async function resolveLaunch(
  args: CliArgs,
  ctx: Context,
  platform: Platform,
  target: StoreBuildRecord,
  bundled: Uint8Array,
  remote: { server: string; token: string; fetchImpl: FetchLike },
): Promise<LaunchAssetRef> {
  if (!args.rollback) return bytecodeLaunch(bundled);
  if (args.rollback === "embedded") {
    const bytes = await embeddedBytecode(args, platform, target);
    const hash = hbcSha256(bytes);
    if (hash.sha256 !== target.embeddedSha256 || hash.size !== target.embeddedSize) {
      throw new ShipError(
        "OTA",
        `The embedded bytecode sha256 ${hash.sha256} does not match the recorded store build ${target.embeddedSha256}.`,
      );
    }
    return { ...hash, bytes };
  }
  return launchAssetForRollback(
    { ...remote, appId: target.appId, platform, channel: args.channel! },
    args.rollback,
    target.runtimeFingerprint,
  );
}

async function embeddedBytecode(
  args: CliArgs,
  platform: Platform,
  target: StoreBuildRecord,
): Promise<Uint8Array> {
  if (args.bytecode) {
    try {
      return new Uint8Array(await readFile(resolve(args.bytecode)));
    } catch (error) {
      throw new ShipError("OTA", `Cannot read --bytecode ${args.bytecode}.`, { cause: error });
    }
  }
  const embedded = await readStoreBytecode(target.artifactPath, platform);
  if (!embedded) {
    throw new ShipError(
      "OTA",
      `Cannot read the store bytecode in ${target.artifactPath}. Pass --bytecode to roll back to embedded.`,
    );
  }
  return embedded;
}

function changedNativeFields(target: StoreBuildRecord, descriptor: DescriptorFileLike): string[] {
  const changes: string[] = [];
  if (descriptor.frameworkId !== target.frameworkId) changes.push("frameworkId");
  if (descriptor.hbcVersion !== target.hbcVersion) changes.push("hbcVersion");
  if ((descriptor.hermesRevision ?? "") !== (target.hermesRevision ?? "")) changes.push("hermesRevision");
  if ((descriptor.sdkVersion ?? "") !== (target.sdkVersion ?? "")) changes.push("sdkVersion");
  if ((descriptor.layoutProvider ?? "") !== (target.layoutProvider ?? "")) changes.push("layoutProvider");
  if (moduleDigest(descriptor.nativeModules) !== moduleDigest(target.nativeModules)) changes.push("nativeModules");
  if (descriptor.runtimeFingerprint && descriptor.runtimeFingerprint !== target.runtimeFingerprint) {
    changes.push("runtimeFingerprint");
  }
  return changes;
}

function moduleDigest(modules: NativeModuleDigest[] | undefined): string {
  return JSON.stringify(
    [...(modules ?? [])]
      .map((entry) => ({ name: entry.name, sha256: entry.sha256 }))
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0)),
  );
}

interface DescriptorFileLike {
  frameworkId: string;
  hbcVersion: number;
  hermesRevision?: string;
  sdkVersion?: string;
  layoutProvider?: string;
  nativeModules?: NativeModuleDigest[];
  runtimeFingerprint?: string;
}
