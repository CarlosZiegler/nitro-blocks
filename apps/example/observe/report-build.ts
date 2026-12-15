/**
 * Proof helper: records a simulator Release build in nitro-ship's OTA registry (as `nitro-ship
 * build` does after a store build) and reports it through nitro-ship's Cloud reporter.
 * Also reports one failed attempt that stops in the build phase, the shape a failing
 * `xcodebuild archive` produces, so the dashboard shows both kinds of builds.
 *
 * Usage: bun observe/report-build.ts <app root> <artifact.ipa> <version> <build number>
 */
import { uuidv7 } from "../../../packages/nitro-ota-publish/src/uuid.ts";
import { createCloudReporter, gitInfo, phase, sha256File, toolVersion } from "../../../packages/nitro-blocks-ship/src/cloud/reporter.ts";
import { loadConfig, resolveProfile } from "../../../packages/nitro-blocks-ship/src/core/config.ts";
import type { Context } from "../../../packages/nitro-blocks-ship/src/core/types.ts";
import { recordStoreBuild } from "../../../packages/nitro-blocks-ship/src/ota/registry.ts";

const [root, artifactPath, version, buildNumber] = process.argv.slice(2);
if (!root || !artifactPath || !version || !buildNumber) throw new Error("Usage: report-build.ts <root> <ipa> <version> <build>");

const quiet = () => {};
const log = { step: quiet, info: quiet, success: quiet, warn: (message: string) => console.error(message), error: quiet };
const config = await loadConfig(root);
const profileName = "development";
const ctx = {
  root,
  config,
  profileName,
  ...resolveProfile(config, profileName),
  dryRun: false,
  log,
  secrets: {
    async get() {
      throw new Error("The proof passes the token in NITRO_CLOUD_TOKEN.");
    },
    async set() {},
    async has() {
      return false;
    },
  },
  runner: { run: async () => ({ code: 1, stdout: "", stderr: "" }) },
  workDir: root,
} as unknown as Context;

const reporter = await createCloudReporter(ctx, { env: process.env });
if (!reporter.enabled) throw new Error("Cloud reporting is not enabled.");
const git = await gitInfo(root);
const appId = ctx.ios!.bundleIdentifier;

const failedId = uuidv7();
const failedStart = new Date(Date.now() - 5 * 60 * 1000).toISOString();
await reporter.build({
  schema: 1,
  buildId: failedId,
  appId,
  platform: "ios",
  profile: "production",
  distribution: "store",
  status: "failed",
  version,
  buildNumber: String(Number(buildNumber) + 1),
  git,
  phases: [phase("version", "succeeded", failedStart, failedStart), phase("build", "failed", failedStart, new Date().toISOString())],
  error: { code: "COMMAND", message: "xcodebuild archive exited with status 65. Check signing for the NitroUI target." },
  logSummary: "** ARCHIVE FAILED **\nThe following build commands failed:\n\tCodeSign NitroUI.app (in target 'NitroUI')",
  tool: { name: "nitro-ship", version: toolVersion },
  startedAt: failedStart,
  finishedAt: new Date().toISOString(),
});

const buildId = uuidv7();
const startedAt = new Date().toISOString();
const base = {
  schema: 1 as const,
  buildId,
  appId,
  platform: "ios" as const,
  profile: profileName,
  distribution: ctx.profile.distribution,
  version,
  git,
  tool: { name: "nitro-ship" as const, version: toolVersion },
  startedAt,
};
await reporter.build({ ...base, status: "running", phases: [phase("inspect", "running", startedAt)] });
const record = await recordStoreBuild(ctx, { platform: "ios", artifactPath, version, buildNumber }, buildId);
if (!record) throw new Error("The artifact has no runtime descriptor.");
const finishedAt = new Date().toISOString();
await reporter.build({
  ...base,
  status: "succeeded",
  buildNumber,
  phases: [phase("inspect", "succeeded", startedAt, finishedAt)],
  runtime: {
    runtimeFingerprint: record.runtimeFingerprint,
    frameworkId: record.frameworkId,
    hbcVersion: record.hbcVersion,
    descriptorSource: record.descriptorSource,
    hermesRevision: record.hermesRevision,
    sdkVersion: record.sdkVersion,
    layoutProvider: record.layoutProvider,
  },
  embedded: { sha256: record.embeddedSha256, size: record.embeddedSize },
  artifact: { kind: "ipa", fileName: "NitroUI.ipa", sha256: await sha256File(artifactPath), size: Bun.file(artifactPath).size },
  finishedAt,
});
console.log(JSON.stringify({ buildId, failedBuildId: failedId, runtimeFingerprint: record.runtimeFingerprint }));
