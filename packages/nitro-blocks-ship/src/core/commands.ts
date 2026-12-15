import { stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { uuidv7 } from "nitro-ota-publish";
import type { BuildPhase, BuildReport, SubmissionReport } from "nitro-blocks-cloud-contract";
import { findArtifact, keepArtifact } from "./artifacts.ts";
import type { CliArgs } from "./args.ts";
import { ShipError } from "./errors.ts";
import {
  artifactKind,
  createCloudReporter,
  failureDetails,
  gitInfo,
  phase,
  sha256File,
  toolVersion,
  type CloudReporter,
} from "../cloud/reporter.ts";
import { composeBytecodeSourceMap, sourceMapDirectoryEnv } from "../cloud/sourcemaps.ts";
import { publishUpdate, type UpdateReport as ShipUpdateReport, type UpdateRuntime } from "../ota/update.ts";
import { applicationId, findRecordedBuild, loadTargetBuild, recordStoreBuild, type StoreBuildRecord } from "../ota/registry.ts";
import { playReleaseReachesTesters, resolvePlayRelease, type PlayRelease } from "./play-release.ts";
import type { Providers } from "./providers.ts";
import type { BuildResult, Context, Platform, SubmitResult } from "./types.ts";
import { version } from "./version.ts";

interface ReportedBuild extends BuildResult {
  /** The Nitro Cloud build id; present when reporting is on. */
  buildId?: string;
}

export async function runCommand(
  args: CliArgs,
  ctx: Context,
  providers: Providers,
  interactive: boolean,
  runtime: UpdateRuntime = { env: process.env },
): Promise<unknown> {
  if (args.command === "version") {
    const versions = await version(ctx, { version: args.version, buildNumber: args.buildNumber });
    for (const [platform, native] of Object.entries(versions)) {
      ctx.log.info(
        `${platform} ${native.version} (build ${native.buildNumber})${ctx.dryRun ? " [dry run]" : ""}`,
      );
    }
    return versions;
  }

  const platforms = selectedPlatforms(args, ctx);
  const [platform] = platforms;
  if (args.command === "credentials") {
    const report = await providers[platform].credentials(ctx, {
      interactive: interactive && !args.yes && !ctx.dryRun,
      repair: args.repair,
      yes: args.yes,
    });
    return { platform, configured: !ctx.dryRun, ...(report === undefined ? {} : { signing: report }) };
  }
  if (args.command === "devices") {
    const devices = providers[platform].devices;
    if (!devices) throw new ShipError("USAGE", `${platform} has no device registration.`);
    return devices(ctx, {
      action: args.devicesAction ?? "list",
      name: args.deviceName,
      udid: args.udid,
      viaUrl: args.viaUrl,
      listen: args.listen,
      publicUrl: args.publicUrl,
    });
  }
  if (
    ctx.profile.distribution === "simulator" &&
    (args.command === "release" || args.command === "submit")
  ) {
    throw new ShipError(
      "CONFIG",
      "Simulator builds are local. Choose a store or internal profile for submission.",
    );
  }

  async function reportSafely<T>(action: () => T | Promise<T>): Promise<T | undefined> {
    try {
      return await action();
    } catch {
      ctx.log.warn("Could not prepare or send a Nitro Cloud report.");
      return undefined;
    }
  }

  const playOptions = { track: args.track, rollout: args.rollout };
  /** The Play release this run writes, or undefined without android.play (submitAndroid reports that). */
  const playRelease = (): PlayRelease | undefined =>
    ctx.android?.play && resolvePlayRelease(ctx.android.play, ctx.profile, playOptions);
  // Reject a forbidden track or rollout before spending a build on it.
  if ((args.command === "release" || args.command === "submit") && platforms.includes("android")) {
    playRelease();
  }

  const cloud = await reportSafely(() => createCloudReporter(ctx, { env: runtime.env, fetchImpl: runtime.cloudFetch }));
  const redact = (text: string) => runtime.redactor?.redact(text) ?? text;

  async function build(target: Platform): Promise<ReportedBuild> {
    ctx.log.step(`Build ${target} using ${ctx.profileName}`);
    const reporting = cloud?.enabled ? await reportSafely(() => startBuildReport(ctx, target)) : undefined;
    const phases: BuildPhase[] = [];
    let current: BuildPhase | undefined;
    const begin = async (name: BuildPhase["name"]) => {
      if (current) phases.push({ ...current, status: "succeeded", finishedAt: new Date().toISOString() });
      current = phase(name, "running", new Date().toISOString());
      if (cloud && reporting) {
        const running = [...phases, current];
        await reportSafely(() => cloud.build({ ...reporting, phases: running }));
      }
    };
    try {
      await begin("version");
      const buildNumber = await providers[target].nextBuildNumber(ctx);
      await begin("build");
      // The NitroUI bundler keeps the bytecode's maps here; they are uploaded below, never shipped.
      const sourceMaps = cloud?.enabled && reporting ? join(ctx.workDir, "sourcemaps", target) : undefined;
      const buildContext = sourceMaps
        ? { ...ctx, profile: { ...ctx.profile, env: { ...ctx.profile.env, [sourceMapDirectoryEnv]: sourceMaps } } }
        : ctx;
      const result = await providers[target].build(buildContext, { buildNumber });
      if (result.platform !== target)
        throw new ShipError(
          "PROVIDER",
          `The ${target} provider returned an artifact for ${result.platform}. Check the provider integration.`,
        );
      await begin("inspect");
      const artifact = await keepArtifact(ctx, result);
      const record = await recordStoreBuild(ctx, artifact, reporting?.buildId);
      phases.push({ ...current!, status: "succeeded", finishedAt: new Date().toISOString() });
      current = undefined;
      (ctx.dryRun ? ctx.log.info : ctx.log.success)(`Artifact ${artifact.artifactPath}`);
      if (artifact.apkPath) ctx.log.info(`Universal APK ${artifact.apkPath}`);
      if (cloud && reporting) {
        await reportSafely(async () => cloud.build(await finishedBuild(ctx, reporting, phases, artifact, record)));
        await reportSafely(() => cloud.uploadArtifact(reporting.buildId, artifact.artifactPath));
        if (sourceMaps && record) {
          await reportSafely(async () => {
            const map = await composeBytecodeSourceMap(sourceMaps, record.embeddedSha256, ctx.root);
            if (!map) {
              ctx.log.warn("The NitroUI bundler kept no source map for this build. JavaScript crashes stay unsymbolicated.");
              return;
            }
            await cloud.uploadSourceMap(
              { appId: record.appId, platform: target, bundleSha256: record.embeddedSha256, buildId: reporting.buildId },
              map,
            );
          });
        }
      }
      return { ...artifact, ...(reporting && { buildId: reporting.buildId }) };
    } catch (error) {
      if (cloud && reporting) {
        const finishedAt = new Date().toISOString();
        if (current) phases.push({ ...current, status: "failed", finishedAt });
        await reportSafely(() => cloud.build({
          ...reporting,
          status: "failed",
          phases,
          ...failureDetails(error, redact),
          finishedAt,
        }));
      }
      throw error;
    }
  }

  async function submit(artifact: ReportedBuild) {
    ctx.log.step(`Submit ${artifact.platform} using ${ctx.profileName}`);
    const buildId =
      artifact.buildId ?? (cloud?.enabled ? (await findRecordedBuild(ctx, artifact.artifactPath))?.buildId : undefined);
    const reporting = cloud?.enabled && buildId
      ? await reportSafely(() => startSubmissionReport(artifact.platform, buildId, playRelease()))
      : undefined;
    if (cloud?.enabled && !buildId) {
      ctx.log.info("Nitro Cloud has no build record for this artifact, so the submission is not reported.");
    }
    if (cloud && reporting) await reportSafely(() => cloud.submission(reporting));
    let result: SubmitResult;
    try {
      result = await providers[artifact.platform].submit(ctx, artifact, {
        skipWait: args.skipWait,
        ...(artifact.platform === "android" ? playOptions : {}),
      });
    } catch (error) {
      if (cloud && reporting) {
        await reportSafely(() => cloud.submission({
          ...reporting,
          status: "failed",
          message: failureDetails(error, redact).error?.message.slice(0, 500),
          finishedAt: new Date().toISOString(),
        }));
      }
      throw error;
    }
    (ctx.dryRun ? ctx.log.info : ctx.log.success)(result.message);
    if (result.url) ctx.log.info(result.url);
    if (cloud && reporting) {
      await reportSafely(() => cloud.submission({
        ...reporting,
        status: submissionStatus(ctx, artifact.platform, Boolean(args.skipWait), playRelease()),
        storeUrl: result.url?.startsWith("https://") ? result.url : undefined,
        message: result.message.slice(0, 500),
        finishedAt: new Date().toISOString(),
      }));
    }
    return result;
  }

  if (args.command === "build") return build(platform);
  if (args.command === "update") {
    const published = await publishUpdate(args, ctx, platforms, runtime);
    if (cloud?.enabled) await reportSafely(() => reportUpdates(ctx, cloud, published, args.fingerprint));
    return published;
  }
  if (args.command === "submit")
    return submit(await findArtifact(ctx, platform, args.artifactPath));
  if (args.command === "release") {
    const builds: ReportedBuild[] = [];
    for (const target of platforms) builds.push(await build(target));
    const submissions = [];
    for (const artifact of builds) submissions.push(await submit(artifact));
    return { builds, submissions };
  }

  throw new ShipError("USAGE", "See nitro-ship --help for available commands.");
}

type StartedBuild = BuildReport & { buildId: string };

async function startBuildReport(ctx: Context, platform: Platform): Promise<StartedBuild> {
  return {
    schema: 1,
    buildId: uuidv7(),
    appId: applicationId(ctx, platform),
    platform,
    profile: ctx.profileName,
    distribution: ctx.profile.distribution,
    status: "running",
    version: ctx.config.app.version,
    git: await gitInfo(ctx.root),
    phases: [],
    tool: { name: "nitro-ship", version: toolVersion },
    startedAt: new Date().toISOString(),
  };
}

async function finishedBuild(
  ctx: Context,
  started: StartedBuild,
  phases: BuildPhase[],
  artifact: BuildResult,
  record: StoreBuildRecord | undefined,
): Promise<BuildReport> {
  const kind = artifactKind(artifact.artifactPath);
  let file: BuildReport["artifact"];
  if (kind && kind !== "app") {
    try {
      const details = await stat(artifact.artifactPath);
      if (!details.isFile()) throw new Error("Expected an artifact file.");
      file = {
        kind,
        fileName: basename(artifact.artifactPath).slice(0, 200),
        sha256: await sha256File(artifact.artifactPath),
        size: details.size,
      };
    } catch {
      ctx.log.warn("Could not read the artifact metadata for Nitro Cloud. The build will still be reported.");
    }
  }
  return {
    ...started,
    status: "succeeded",
    version: artifact.version,
    buildNumber: artifact.buildNumber,
    phases,
    runtime: record && {
      runtimeFingerprint: record.runtimeFingerprint,
      frameworkId: record.frameworkId,
      hbcVersion: record.hbcVersion,
      descriptorSource: record.descriptorSource,
      hermesRevision: record.hermesRevision,
      sdkVersion: record.sdkVersion,
      layoutProvider: record.layoutProvider,
    },
    embedded: record && { sha256: record.embeddedSha256, size: record.embeddedSize },
    artifact: file,
    finishedAt: new Date().toISOString(),
  };
}

function startSubmissionReport(
  platform: Platform,
  buildId: string,
  play: PlayRelease | undefined,
): SubmissionReport {
  return {
    schema: 1,
    submissionId: uuidv7(),
    buildId,
    store: platform === "ios" ? "app-store-connect" : "google-play",
    track: platform === "ios" ? "testflight" : play?.track,
    status: "uploading",
    attempt: 1,
    startedAt: new Date().toISOString(),
  };
}

/** How far the store confirmed the upload. Nitro Ship waits for TestFlight processing unless told not to. */
function submissionStatus(
  ctx: Context,
  platform: Platform,
  skipWait: boolean,
  play: PlayRelease | undefined,
): SubmissionReport["status"] {
  if (platform === "ios") {
    if (ctx.profile.distribution !== "store") return "unknown";
    return skipWait ? "uploaded" : "available_to_testers";
  }
  return play && playReleaseReachesTesters(play) ? "available_to_testers" : "uploaded";
}

/**
 * Reports each published update and uploads its source map. Every platform reports on its own: a map
 * that cannot be composed for one never keeps the other's update or map from the Cloud.
 */
export async function reportUpdates(
  ctx: Context,
  cloud: CloudReporter,
  published: ShipUpdateReport | ShipUpdateReport[],
  fingerprint: string | undefined,
): Promise<void> {
  for (const report of Array.isArray(published) ? published : [published]) {
    const { updateId, sequence } = report;
    if (!report.uploaded || !updateId || !sequence) continue;
    try {
      const target = await loadTargetBuild(ctx, report.platform, fingerprint ?? report.target.runtimeFingerprint).catch(
        () => undefined,
      );
      await cloud.update({
        schema: 1,
        updateId,
        appId: report.appId,
        platform: report.platform,
        channel: report.channel,
        sequence,
        rollout: report.rollout,
        runtimeFingerprint: report.target.runtimeFingerprint,
        bundle: { sha256: report.bundle.sha256, size: report.bundle.size },
        keyId: ctx.config.ota?.keyId,
        rollbackTo: report.rollback,
        targetBuildId: target?.buildId,
        publishedAt: new Date().toISOString(),
      });
    } catch {
      ctx.log.warn(`Could not send the Nitro Cloud report of the ${report.platform} update.`);
    }
    try {
      const map = await composeBytecodeSourceMap(join(ctx.workDir, `ota-${report.platform}`), report.bundle.sha256, ctx.root);
      if (map) {
        await cloud.uploadSourceMap(
          { appId: report.appId, platform: report.platform, bundleSha256: report.bundle.sha256, updateId },
          map,
        );
      }
    } catch {
      ctx.log.warn(`Could not compose or upload the ${report.platform} source map. Its JavaScript crashes stay unsymbolicated.`);
    }
  }
}

function selectedPlatforms(args: CliArgs, ctx: Context): Platform[] {
  if (!args.platform) throw new ShipError("USAGE", "Pass --platform ios or android.");
  const platforms: Platform[] = args.platform === "all" ? ["ios", "android"] : [args.platform];
  for (const platform of platforms) {
    if (!ctx[platform]) {
      throw new ShipError(
        "CONFIG",
        `Add ${platform} configuration to nitro-ship.json for profile ${ctx.profileName}.`,
      );
    }
  }
  return platforms;
}
