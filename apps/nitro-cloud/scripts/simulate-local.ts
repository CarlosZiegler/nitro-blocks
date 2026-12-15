/**
 * End-to-end proof against a LOCAL Nitro Cloud and a LOCAL nitro-ota-server. Nothing here talks to
 * a remote host: every URL must be http://127.0.0.1 or http://localhost.
 *
 * It drives the real producers instead of writing SQL:
 * - `ship`: a 30-day build and submission history sent through nitro-ship's own Cloud reporter
 *   (`createCloudReporter`, the code `nitro-ship build/release` uses), as fixture reports.
 * - `devices`: nitro-observe device batches (the wire envelope of the native client) for a week of
 *   launches, with store upgrades inside the week (one after a failed launch on the old version),
 *   then `nitro-ship update` publishes signed updates to the local OTA server with the committed
 *   test key and reports them to the Cloud, and the simulated devices check the OTA server, verify
 *   and download what it serves, launch it and report the outcome: confirmed, staged for the next
 *   start, a failed apply (download lost) or a failed launch that rolls back.
 *
 * - crashes (end of `devices`): a source map for the iOS update's bundle goes through the Cloud API,
 *   then a few installs report native crashes, JavaScript errors, an ANR and a hang on a later
 *   launch, in the schema 2 envelope with the device model.
 *
 * Every phase writes what it sent to `--out` so the dashboard numbers can be reconciled.
 *
 *   bun scripts/simulate-local.ts ship --cloud http://127.0.0.1:8790 --project prj_… --token nct_… --out sent.json
 *   bun scripts/simulate-local.ts devices --cloud … --project … --token … --ota http://127.0.0.1:8787 \
 *     --ota-token … --ios-key nik_… --android-key nik_… --out sent.json
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeMappings,
  uuidv7,
  type BuildReport,
  type CrashReport,
  type DeviceEvent,
  type Segment,
  type SubmissionReport,
} from "nitro-blocks-cloud-contract";
import {
  fallbackDescriptor,
  hbcSha256,
  runtimeFingerprint,
  sha256Hex,
  syntheticHbc,
  verifyEnvelope,
} from "nitro-ota-publish";
import { main } from "../../../packages/nitro-blocks-ship/src/cli.ts";
import { createCloudReporter } from "../../../packages/nitro-blocks-ship/src/cloud/reporter.ts";
import type { Context } from "../../../packages/nitro-blocks-ship/src/core/types.ts";

const args = Object.fromEntries(
  process.argv.slice(3).flatMap((value, index, all) => (value.startsWith("--") ? [[value.slice(2), all[index + 1] ?? ""]] : [])),
);
const phase = process.argv[2];
const now = Date.now();
const DAY = 86_400_000;
const bundleId = "com.example.nitroui";
const keyFile = fileURLToPath(new URL("../../../packages/nitro-ota-publish/test/fixtures/test-key.json", import.meta.url));
const publicKeys = { "test-2026-12": "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k" };

function loopback(name: string): string {
  const value = args[name];
  if (!value) throw new Error(`Pass --${name}.`);
  const url = new URL(value);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)) {
    throw new Error(`--${name} must be a local http://127.0.0.1 origin; this script never talks to a remote host.`);
  }
  return url.origin;
}

/** Deterministic pseudo-random numbers, so a rerun sends the same history. */
let seed = 20261204;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const hex = (length: number) => Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join("");
const iso = (ms: number) => new Date(ms).toISOString();
/** A time on the UTC day `daysBack` days ago. */
const dayAt = (daysBack: number, hour: number, minute = 0) => {
  const today = new Date(now);
  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysBack, hour, minute);
};

type Platform = "ios" | "android";
const frameworkId = (version: string) => sha256Hex(new TextEncoder().encode(`nitro-example-framework-${version}`));
const fingerprint = (platform: Platform, version: string) =>
  runtimeFingerprint(fallbackDescriptor({ appId: bundleId, platform, frameworkId: frameworkId(version), hbcVersion: 96 }));

// ---------------------------------------------------------------------------------------------
// Phase 1: builds and submissions through nitro-ship's reporter.

interface FixtureBuild {
  platform: Platform;
  version: string;
  build: number;
  daysBack: number;
  hour: number;
  minutes: number;
  status: "succeeded" | "failed";
  commitMinutesBefore: number;
  sizeMb?: number;
  error?: { code: string; message: string };
  /** Store outcome: minutes from the end of the build to the store's confirmation. */
  submission?: { status: SubmissionReport["status"]; minutes: number };
}

const history: FixtureBuild[] = [
  { platform: "ios", version: "1.4.0", build: 40, daysBack: 27, hour: 9, minutes: 11.2, status: "succeeded", commitMinutesBefore: 42, sizeMb: 41.2 },
  { platform: "ios", version: "1.4.0", build: 41, daysBack: 24, hour: 14, minutes: 12.1, status: "succeeded", commitMinutesBefore: 25, sizeMb: 41.4, submission: { status: "available_to_testers", minutes: 38 } },
  { platform: "ios", version: "1.4.0", build: 42, daysBack: 20, hour: 10, minutes: 3.1, status: "failed", commitMinutesBefore: 90, error: { code: "SIGNING", message: "No profile for team matches the bundle id." } },
  { platform: "ios", version: "1.4.0", build: 42, daysBack: 19, hour: 11, minutes: 12.6, status: "succeeded", commitMinutesBefore: 1500, sizeMb: 41.5, submission: { status: "available_to_testers", minutes: 52 } },
  { platform: "ios", version: "1.5.0", build: 43, daysBack: 13, hour: 16, minutes: 13.0, status: "succeeded", commitMinutesBefore: 64, sizeMb: 43.0, submission: { status: "available_to_testers", minutes: 41 } },
  { platform: "ios", version: "1.5.0", build: 44, daysBack: 9, hour: 9, minutes: 6.2, status: "failed", commitMinutesBefore: 18, error: { code: "COMMAND", message: "xcodebuild archive failed: Swift compiler error." } },
  { platform: "ios", version: "1.5.0", build: 44, daysBack: 8, hour: 10, minutes: 12.2, status: "succeeded", commitMinutesBefore: 1400, sizeMb: 43.2, submission: { status: "available_to_testers", minutes: 47 } },
  { platform: "ios", version: "1.5.0", build: 45, daysBack: 4, hour: 15, minutes: 13.5, status: "succeeded", commitMinutesBefore: 33, sizeMb: 49.3, submission: { status: "uploaded", minutes: 9 } },
  { platform: "ios", version: "1.5.0", build: 46, daysBack: 1, hour: 8, minutes: 12.8, status: "succeeded", commitMinutesBefore: 55, sizeMb: 49.4, submission: { status: "available_to_testers", minutes: 44 } },
  { platform: "android", version: "1.4.0", build: 40, daysBack: 26, hour: 9, minutes: 6.1, status: "succeeded", commitMinutesBefore: 30, sizeMb: 23.1 },
  { platform: "android", version: "1.4.0", build: 41, daysBack: 21, hour: 13, minutes: 6.4, status: "succeeded", commitMinutesBefore: 47, sizeMb: 23.2, submission: { status: "available_to_testers", minutes: 12 } },
  { platform: "android", version: "1.5.0", build: 42, daysBack: 14, hour: 10, minutes: 7.0, status: "succeeded", commitMinutesBefore: 120, sizeMb: 24.0, submission: { status: "available_to_testers", minutes: 15 } },
  { platform: "android", version: "1.5.0", build: 43, daysBack: 10, hour: 9, minutes: 2.2, status: "failed", commitMinutesBefore: 21, error: { code: "COMMAND", message: "Gradle task :app:bundleRelease failed." } },
  { platform: "android", version: "1.5.0", build: 43, daysBack: 10, hour: 12, minutes: 7.2, status: "succeeded", commitMinutesBefore: 200, sizeMb: 24.1 },
  { platform: "android", version: "1.5.0", build: 44, daysBack: 5, hour: 11, minutes: 7.5, status: "succeeded", commitMinutesBefore: 36, sizeMb: 24.2, submission: { status: "failed", minutes: 3 } },
  { platform: "android", version: "1.5.0", build: 45, daysBack: 2, hour: 14, minutes: 6.9, status: "succeeded", commitMinutesBefore: 28, sizeMb: 24.3, submission: { status: "available_to_testers", minutes: 14 } },
];

function silentContext(root: string): Context {
  const quiet = () => {};
  return {
    root,
    dryRun: false,
    config: { cloud: { url: loopback("cloud"), projectId: args.project } },
    secrets: { get: async () => "", has: async () => false, set: async () => {} },
    log: { step: quiet, info: quiet, warn: (message: string) => console.warn(message), success: quiet, error: quiet },
  } as unknown as Context;
}

async function ship() {
  const root = await mkdtemp(join(tmpdir(), "nitro-cloud-sim-"));
  try {
    const reporter = await createCloudReporter(silentContext(root), { env: { NITRO_CLOUD_TOKEN: args.token } });
    if (!reporter.enabled) throw new Error("The reporter is disabled; check --token.");
    const sent: unknown[] = [];
    for (const fixture of history) {
      const started = dayAt(fixture.daysBack, fixture.hour);
      const finished = started + Math.round(fixture.minutes * 60_000);
      const buildId = uuidv7();
      const embedded = hbcSha256(syntheticHbc(96, frameworkId(fixture.version), new TextEncoder().encode(`${fixture.platform}-${fixture.build}`)));
      const kind = fixture.platform === "ios" ? "ipa" : "aab";
      const report: BuildReport = {
        schema: 1,
        buildId,
        appId: bundleId,
        platform: fixture.platform,
        profile: "production",
        distribution: "store",
        status: fixture.status,
        version: fixture.version,
        buildNumber: String(fixture.build),
        git: { commit: hex(40), branch: "main", dirty: false, committedAt: iso(started - fixture.commitMinutesBefore * 60_000) },
        phases: [
          { name: "version", status: "succeeded", startedAt: iso(started), finishedAt: iso(started + 4_000) },
          {
            name: "build",
            status: fixture.status,
            startedAt: iso(started + 4_000),
            finishedAt: iso(fixture.status === "succeeded" ? finished - 20_000 : finished),
          },
          ...(fixture.status === "succeeded"
            ? [{ name: "inspect" as const, status: "succeeded" as const, startedAt: iso(finished - 20_000), finishedAt: iso(finished) }]
            : []),
        ],
        ...(fixture.status === "succeeded" && {
          runtime: {
            runtimeFingerprint: fingerprint(fixture.platform, fixture.version),
            frameworkId: frameworkId(fixture.version),
            hbcVersion: 96,
            descriptorSource: "hbc-header" as const,
          },
          embedded: { sha256: embedded.sha256, size: embedded.size },
          artifact: {
            kind,
            fileName: `NitroUI-${fixture.version}-${fixture.build}.${kind}`,
            sha256: hex(64),
            size: Math.round(fixture.sizeMb! * 1024 * 1024),
          },
        }),
        ...(fixture.error && { error: fixture.error }),
        tool: { name: "nitro-ship", version: "0.1.0" },
        startedAt: iso(started),
        finishedAt: iso(finished),
      };
      await reporter.build({ ...report, status: "running", phases: report.phases.slice(0, 1), finishedAt: undefined, error: undefined });
      await reporter.build(report);
      let submission: SubmissionReport | undefined;
      if (fixture.submission) {
        submission = {
          schema: 1,
          submissionId: uuidv7(),
          buildId,
          store: fixture.platform === "ios" ? "app-store-connect" : "google-play",
          track: fixture.platform === "ios" ? "testflight" : "internal",
          status: "uploading",
          attempt: 1,
          startedAt: iso(finished + 30_000),
        };
        await reporter.submission(submission);
        submission = {
          ...submission,
          status: fixture.submission.status,
          finishedAt: iso(finished + fixture.submission.minutes * 60_000),
          message: fixture.submission.status === "failed" ? "The Play Console rejected the version code." : undefined,
        };
        await reporter.submission(submission);
      }
      sent.push({ build: report, submission });
    }
    await save({ ship: { sentAt: iso(now), builds: sent } });
    console.log(`Reported ${history.length} builds through the nitro-ship reporter.`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------------------------
// Phase 2: devices, nitro-ship update and OTA adoption.

interface Release {
  version: string;
  build: number;
}

interface Install extends Release {
  id: string;
  /** NitroOTA's own install id, sent to the OTA server for the rollout cohort. */
  otaInstall: string;
  platform: Platform;
  os: string;
  /** The hardware model identifier the envelope carries. */
  model: string;
  /** A store upgrade inside the week: launches before that UTC day ran `from`, later ones `version`. */
  upgrade?: { daysBack: number; from: Release };
}

const models: Record<Platform, string[]> = {
  ios: ["iPhone16,2", "iPhone17,1", "iPhone15,3", "iPhone14,7"],
  android: ["Pixel 7a", "Pixel 8", "SM-S918B", "Pixel 6"],
};

function installs(): Install[] {
  const make = (platform: Platform, version: string, build: number, systems: string[]) =>
    systems.map(
      (os, index): Install => ({
        id: crypto.randomUUID(),
        otaInstall: crypto.randomUUID(),
        platform,
        version,
        build,
        os,
        model: models[platform][(index + build) % models[platform].length]!,
      }),
    );
  const upgraded = (list: Install[], count: number, daysBack: number, to: Release) =>
    list.map((install, index) =>
      index < count ? { ...install, ...to, upgrade: { daysBack, from: { version: install.version, build: install.build } } } : install,
    );
  return [
    ...make("ios", "1.5.0", 44, ["26.1", "26.1", "26.1", "26.1", "26.1", "26.0", "26.0", "26.0", "18.6", "18.6"]),
    ...make("ios", "1.5.0", 46, ["26.1", "26.1"]),
    // Three iOS 1.4.0 installs move to the 1.5.0 (46) store build two days ago.
    ...upgraded(make("ios", "1.4.0", 42, ["18.6", "18.6", "18.6", "26.0", "26.0", "26.0"]), 3, 2, { version: "1.5.0", build: 46 }),
    ...make("android", "1.5.0", 45, ["16", "16", "16", "16", "15", "15", "15", "14"]),
    // Two Android 1.4.0 installs move to 1.5.0 (45) three days ago.
    ...upgraded(make("android", "1.4.0", 41, ["15", "15", "14", "14"]), 2, 3, { version: "1.5.0", build: 45 }),
  ];
}

/** The store build an install ran on the UTC day `daysBack` days ago. */
const releaseOn = (install: Install, daysBack: number): Release =>
  install.upgrade && daysBack > install.upgrade.daysBack ? install.upgrade.from : install;

interface SentSession {
  install: string;
  platform: Platform;
  version: string;
  build: number;
  os: string;
  startedAt: string;
  bundle: "embedded" | "ota";
  updateId?: string;
  failed: boolean;
}

const sessions: SentSession[] = [];
const otaEvents: { install: string; platform: Platform; type: string; updateId?: string; detail?: string; at: string }[] = [];

async function sendBatch(install: Install, keys: Record<Platform, string>, events: DeviceEvent[], release: Release = install) {
  const response = await fetch(`${loopback("cloud")}/v1/ingest/events`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-nitro-ingest-key": keys[install.platform] },
    body: JSON.stringify({
      schema: 2,
      sdk: { name: "nitro-observe", version: "0.2.0" },
      app: {
        appId: bundleId,
        platform: install.platform,
        version: release.version,
        buildNumber: String(release.build),
        runtimeFingerprint: fingerprint(install.platform, release.version),
        channel: "production",
      },
      device: { osVersion: install.os, model: install.model },
      installId: install.id,
      sentAt: iso(Date.now()),
      events,
    }),
  });
  const body = (await response.json()) as { accepted?: number; rejected?: number; error?: string };
  if (!response.ok || body.rejected) throw new Error(`Ingest refused a batch: ${response.status} ${JSON.stringify(body)}`);
}

function launch(
  install: Install,
  at: number,
  bundle: { source: "embedded" | "ota"; updateId?: string; sha256?: string },
  failed = false,
  release: Release = install,
) {
  const sessionId = uuidv7();
  const events: DeviceEvent[] = [
    { eventId: uuidv7(), sessionId, type: "session_started", at: iso(at), bundle: { source: bundle.source, ...(bundle.updateId && { updateId: bundle.updateId, sha256: bundle.sha256 }) } },
  ];
  if (bundle.source === "ota") events.push({ eventId: uuidv7(), sessionId, type: "ota_executed", at: iso(at + 200), updateId: bundle.updateId, attempt: 1 });
  if (failed) events.push({ eventId: uuidv7(), sessionId, type: "launch_failed", at: iso(at + 900), ...(bundle.updateId && { updateId: bundle.updateId }) });
  else if (bundle.source === "ota") events.push({ eventId: uuidv7(), sessionId, type: "ota_ready", at: iso(at + 1_500), updateId: bundle.updateId });
  sessions.push({
    install: install.id,
    platform: install.platform,
    version: release.version,
    build: release.build,
    os: install.os,
    startedAt: iso(at),
    bundle: bundle.source,
    updateId: bundle.updateId,
    failed,
  });
  return { sessionId, events };
}

/**
 * A week of launches before any update: one or two a day on most days. Two installs fail a launch
 * on 1.4.0 and upgrade to 1.5.0 afterwards, so they show up under both versions.
 */
async function weekOfLaunches(list: Install[], keys: Record<Platform, string>) {
  const failedOn = new Map([
    [list.find((install) => install.platform === "ios" && install.upgrade)!.id, 3],
    [list.filter((install) => install.platform === "android" && install.upgrade)[1]!.id, 5],
  ]);
  for (const install of list) {
    // One batch per store build: the app block of a batch names the version that sent it.
    const batches = new Map<Release, DeviceEvent[]>();
    for (let daysBack = 6; daysBack >= 1; daysBack -= 1) {
      const failing = failedOn.get(install.id) === daysBack;
      if (!failing && random() < 0.3) continue;
      const release = releaseOn(install, daysBack);
      const events = batches.get(release) ?? [];
      batches.set(release, events);
      const count = random() < 0.4 ? 2 : 1;
      for (let index = 0; index < count; index += 1) {
        const at = dayAt(daysBack, 7 + Math.floor(random() * 14), Math.floor(random() * 60));
        const failed = failing && index === 0;
        events.push(...launch(install, at, { source: "embedded" }, failed, release).events);
        // A failed launch is followed by a relaunch a minute later.
        if (failed) events.push(...launch(install, at + 60_000, { source: "embedded" }, false, release).events);
      }
    }
    for (const [release, events] of batches) if (events.length) await sendBatch(install, keys, events, release);
  }
}

async function publish(platform: Platform, rollout: number) {
  const root = await mkdtemp(join(tmpdir(), "nitro-cloud-sim-"));
  try {
    const version = "1.5.0";
    const store = hbcSha256(syntheticHbc(96, frameworkId(version), new TextEncoder().encode(`${platform}-store`)));
    const config = {
      app: { name: "NitroUI", version },
      ios: { project: "ios/App.xcodeproj", scheme: "App", bundleIdentifier: bundleId },
      android: { projectDir: "android", applicationId: bundleId },
      profiles: { production: { distribution: "store" } },
      ota: { server: loopback("ota"), keyId: "test-2026-12" },
      cloud: { url: loopback("cloud"), projectId: args.project },
    };
    await writeFile(join(root, "nitro-ship.json"), `${JSON.stringify(config, null, 2)}\n`);
    const registry = join(root, ".nitro-ship", "ota-registry");
    await mkdir(registry, { recursive: true });
    const record = {
      schema: 1,
      appId: bundleId,
      platform,
      profile: "production",
      version,
      buildNumber: platform === "ios" ? "46" : "45",
      artifactPath: join(root, "unused"),
      frameworkId: frameworkId(version),
      hbcVersion: 96,
      runtimeFingerprint: fingerprint(platform, version),
      descriptorSource: "hbc-header",
      embeddedSha256: store.sha256,
      embeddedSize: store.size,
      recordedAt: iso(now - DAY),
    };
    await writeFile(join(registry, "production.json"), `${JSON.stringify({ schema: 1, builds: [record] }, null, 2)}\n`);
    const output: string[] = [];
    const code = await main(
      ["update", "--platform", platform, "--channel", "production", "--rollout", String(rollout), "--json"],
      {
        root,
        output: { stdout: (data) => output.push(data), stderr: () => {}, color: false },
        env: {
          NITRO_OTA_KEY_FILE: keyFile,
          NITRO_OTA_ADMIN_TOKEN: args["ota-token"],
          NITRO_CLOUD_TOKEN: args.token,
        },
        secrets: { get: async () => "", has: async () => false, set: async () => {} },
        ota: {
          bundle: {
            async bundle() {
              const bytes = syntheticHbc(96, frameworkId(version), new TextEncoder().encode(`${platform}-update-1`));
              return { bytes, frameworkId: frameworkId(version), hbcVersion: 96, referencedAssets: [] };
            },
          },
        },
      },
    );
    if (code !== 0) throw new Error(`nitro-ship update failed: ${output.join("")}`);
    const result = JSON.parse(output.join("")).result as { updateId: string; sequence: number; rollout: number };
    console.log(`nitro-ship update published ${platform} #${result.sequence} at ${result.rollout}%.`);
    return result;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** One install opens the app today: it checks the OTA server, downloads what it serves and relaunches. */
async function adopt(install: Install, keys: Record<Platform, string>, plan: { relaunch: boolean; fails: boolean; dropDownload: boolean }) {
  const origin = loopback("ota");
  const start = Date.now() - 20 * 60_000;
  const first = launch(install, start, { source: "embedded" });
  const events = [...first.events];
  const check = await fetch(
    `${origin}/v1/${bundleId}/${install.platform}/production/latest?fingerprint=${fingerprint(install.platform, install.version)}&install=${install.otaInstall}`,
  );
  if (check.status === 204) {
    await sendBatch(install, keys, events);
    return "none";
  }
  const envelope = (await check.json()) as Parameters<typeof verifyEnvelope>[0];
  const verified = verifyEnvelope(envelope, {
    publicKeys,
    now: new Date(),
    runtimeFingerprint: fingerprint(install.platform, install.version),
    highestSequence: 0,
    appId: bundleId,
    platform: install.platform,
  });
  if (verified.verdict !== "valid" || !verified.manifest) throw new Error(`The OTA envelope did not verify: ${verified.verdict}`);
  const manifest = verified.manifest;
  const record = (type: DeviceEvent["type"], at: number, extra: Partial<DeviceEvent> = {}) => {
    events.push({ eventId: uuidv7(), sessionId: first.sessionId, type, at: iso(at), updateId: manifest.updateId, ...extra });
    otaEvents.push({ install: install.id, platform: install.platform, type, updateId: manifest.updateId, detail: extra.detail, at: iso(at) });
  };
  record("ota_offered", start + 2_000);
  if (plan.dropDownload) {
    record("ota_rejected", start + 9_000, { detail: "network" });
    await sendBatch(install, keys, events);
    return "rejected";
  }
  // The manifest names the bundle relative to the OTA server, as the native client resolves it.
  const blobUrl = new URL(manifest.launchAsset.url, origin);
  if (blobUrl.origin !== origin) throw new Error(`The manifest points the bundle at another host: ${blobUrl.origin}`);
  const blob = await fetch(blobUrl);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (sha256Hex(bytes) !== manifest.launchAsset.sha256) throw new Error("The downloaded bundle does not match the manifest.");
  record("ota_staged", start + 6_000);
  if (!plan.relaunch) {
    await sendBatch(install, keys, events);
    return "staged";
  }
  const second = launch(install, start + 5 * 60_000, { source: "ota", updateId: manifest.updateId, sha256: manifest.launchAsset.sha256 }, plan.fails);
  events.push(...second.events);
  otaEvents.push({ install: install.id, platform: install.platform, type: "ota_executed", updateId: manifest.updateId, at: iso(start + 5 * 60_000) });
  if (!plan.fails) {
    otaEvents.push({ install: install.id, platform: install.platform, type: "ota_ready", updateId: manifest.updateId, at: iso(start + 5 * 60_000 + 1_500) });
    await sendBatch(install, keys, events);
    return "confirmed";
  }
  // The next start quarantines the update and falls back to the embedded bundle.
  const third = launch(install, start + 6 * 60_000, { source: "embedded" });
  events.push(
    ...third.events,
    { eventId: uuidv7(), sessionId: third.sessionId, type: "ota_rolled_back", at: iso(start + 6 * 60_000 + 100), updateId: manifest.updateId, detail: "launch-failed" },
    { eventId: uuidv7(), sessionId: third.sessionId, type: "launch_fallback", at: iso(start + 6 * 60_000 + 150), updateId: manifest.updateId, detail: "quarantined" },
  );
  otaEvents.push({ install: install.id, platform: install.platform, type: "ota_rolled_back", updateId: manifest.updateId, detail: "launch-failed", at: iso(start + 6 * 60_000 + 100) });
  await sendBatch(install, keys, events);
  return "rolled_back";
}

async function devices() {
  const keys = { ios: args["ios-key"], android: args["android-key"] } as Record<Platform, string>;
  if (!keys.ios || !keys.android) throw new Error("Pass --ios-key and --android-key from Settings.");
  const list = installs();
  await weekOfLaunches(list, keys);
  const published = { ios: await publish("ios", 100), android: await publish("android", 50) };
  const outcomes: Record<string, number> = {};
  const eligible = list.filter((install) => install.version === "1.5.0");
  const iosEligible = eligible.filter((install) => install.platform === "ios");
  // iOS ships at 100 %, so every eligible iOS install is served and the planned failures happen;
  // Android at 50 % reaches only the installs in the OTA server's cohort.
  for (const install of list) {
    const ios = iosEligible.indexOf(install);
    const plan = {
      // Two iOS installs only download the update today; they run it on their next start.
      relaunch: !(ios >= iosEligible.length - 2),
      // The first iOS install fails to launch the update and rolls back to the embedded bundle.
      fails: ios === 0,
      // The second iOS install loses the network while downloading: a failed apply.
      dropDownload: ios === 1,
    };
    const outcome = await adopt(install, keys, plan);
    outcomes[`${install.platform}:${install.version}:${outcome}`] = (outcomes[`${install.platform}:${install.version}:${outcome}`] ?? 0) + 1;
  }
  const crashes = await reportCrashes(list, keys, published.ios.updateId);
  await save({
    devices: {
      sentAt: iso(Date.now()),
      // otaInstall lets the reconciliation recompute the OTA server's rollout cohort.
      installs: list.map(({ id, otaInstall, platform, version, build, os, model, upgrade }) => ({
        id,
        otaInstall,
        platform,
        version,
        build,
        os,
        model,
        upgrade,
      })),
      crashes,
      fingerprints: {
        ios: { "1.4.0": fingerprint("ios", "1.4.0"), "1.5.0": fingerprint("ios", "1.5.0") },
        android: { "1.4.0": fingerprint("android", "1.4.0"), "1.5.0": fingerprint("android", "1.5.0") },
      },
      sessions,
      otaEvents,
      published,
      outcomes,
    },
  });
  console.log(`Sent ${sessions.length} sessions from ${list.length} installs; OTA outcomes ${JSON.stringify(outcomes)}.`);
}

// ---------------------------------------------------------------------------------------------
// Phase 3: crashes on a later launch, with a source map for the iOS update's bundle.

/** Functions of the simulated update bundle, by bytecode offset, in the shape nitro-ship uploads. */
const updateMap = {
  sources: ["src/screens/Checkout.tsx", "src/lib/money.ts", "src/screens/Settings.tsx", "node_modules/react/cjs/react.production.js"],
  names: ["CheckoutScreen", "formatTotal", "onToggleSync", "renderWithHooks"],
  segments: [
    [0, 0, 41, 2, 0],
    [400, 1, 17, 9, 1],
    [900, 2, 88, 4, 2],
    [1400, 3, 4120, 0, 3],
  ] as Segment[],
};

async function uploadUpdateMap(updateId: string): Promise<string> {
  const version = "1.5.0";
  const { sha256 } = hbcSha256(syntheticHbc(96, frameworkId(version), new TextEncoder().encode("ios-update-1")));
  const response = await fetch(`${loopback("cloud")}/v1/projects/${args.project}/sourcemaps/${sha256}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${args.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      schema: 1,
      appId: bundleId,
      platform: "ios",
      bundleSha256: sha256,
      updateId,
      kind: "hermes-bytecode",
      map: {
        version: 3,
        sources: updateMap.sources,
        names: updateMap.names,
        mappings: encodeMappings([updateMap.segments]),
      },
    }),
  });
  if (!response.ok) throw new Error(`The Cloud refused the source map: ${response.status} ${await response.text()}`);
  return sha256;
}

interface SentCrash {
  install: string;
  platform: Platform;
  kind: CrashReport["kind"];
  version: string;
  build: number;
  model: string;
  bundle: string;
}

/** Installs crash in a session today and report it on their next launch, like MetricKit and ApplicationExitInfo. */
async function reportCrashes(list: Install[], keys: Record<Platform, string>, iosUpdateId: string): Promise<SentCrash[]> {
  const sha256 = await uploadUpdateMap(iosUpdateId);
  const ios = list.filter((install) => install.platform === "ios" && install.version === "1.5.0");
  const android = list.filter((install) => install.platform === "android" && install.version === "1.5.0");
  const jsFatal = (offset: number): Omit<CrashReport, "bundle" | "attributed"> => ({
    kind: "js_fatal",
    exception: { type: "TypeError" },
    message: "Cannot read property 'amount' of undefined",
    frames: [
      { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: offset },
      { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: 120 },
      { type: "js", function: "anonymous", file: "main.hbc", line: 1, column: 1500 },
    ],
  });
  const plans: { install: Install; ota: boolean; report: Omit<CrashReport, "bundle" | "attributed"> }[] = [
    { install: ios[2]!, ota: true, report: jsFatal(420) },
    { install: ios[3]!, ota: true, report: jsFatal(460) },
    {
      install: ios[4]!,
      ota: false,
      report: {
        kind: "native_crash",
        exception: { type: "EXC_BAD_ACCESS", signal: "SIGSEGV", code: "KERN_INVALID_ADDRESS" },
        frames: [
          { type: "native", image: "libobjc.A.dylib", offset: 30_212 },
          { type: "native", image: "NitroUI", offset: 1_482_120, inApp: true },
          { type: "native", image: "UIKitCore", offset: 9_120_334 },
        ],
      },
    },
    {
      install: ios[5]!,
      ota: false,
      report: {
        kind: "js_error",
        exception: { type: "Error" },
        message: "Sync failed with status 503",
        frames: [{ type: "js", function: "onToggleSync", file: "main.hbc", line: 1, column: 77_000 }],
      },
    },
    {
      install: ios[6]!,
      ota: false,
      report: {
        kind: "hang",
        exception: { type: "Hang" },
        frames: [
          { type: "native", image: "libsystem_kernel.dylib", offset: 4_120 },
          { type: "native", image: "NitroUI", offset: 402_116, inApp: true },
        ],
      },
    },
    {
      install: android[0]!,
      ota: false,
      report: {
        kind: "native_crash",
        exception: { type: "SIGSEGV", signal: "SIGSEGV", code: "SEGV_MAPERR" },
        frames: [
          { type: "native", image: "libhermes.so", offset: 812_004, symbol: "hermes::vm::JSObject::getNamed_RJS" },
          { type: "native", image: "libnitroui.so", offset: 92_120, inApp: true },
        ],
      },
    },
    {
      install: android[1]!,
      ota: false,
      report: {
        kind: "anr",
        exception: { type: "ANR" },
        frames: [
          { type: "jvm", symbol: "android.os.MessageQueue.nativePollOnce", file: "MessageQueue.java" },
          { type: "jvm", symbol: "com.example.nitroui.MainActivity.onResume", file: "MainActivity.kt", line: 42, inApp: true },
        ],
      },
    },
  ];
  const sent: SentCrash[] = [];
  for (const [index, { install, ota, report }] of plans.entries()) {
    const crashedAt = Date.now() - (90 - index * 5) * 60_000;
    const crashed = launch(install, crashedAt, ota ? { source: "ota", updateId: iosUpdateId, sha256 } : { source: "embedded" });
    const bundle = ota ? { source: "ota" as const, updateId: iosUpdateId, sha256 } : { source: "embedded" as const };
    // The OS hands the report to the next launch, which sends it with its own session.
    const next = launch(install, crashedAt + 10 * 60_000, { source: "embedded" });
    const crash: DeviceEvent = {
      eventId: uuidv7(),
      sessionId: crashed.sessionId,
      type: "crash",
      at: iso(crashedAt + 60_000),
      crash: { ...report, bundle, attributed: true },
    };
    // A crashed OTA launch never reaches ota_ready.
    const events = crashed.events.filter((event) => event.type !== "ota_ready");
    await sendBatch(install, keys, [...events, ...next.events, crash]);
    sent.push({
      install: install.id,
      platform: install.platform,
      kind: report.kind,
      version: install.version,
      build: install.build,
      model: install.model,
      bundle: ota ? iosUpdateId : "embedded",
    });
  }
  console.log(`Sent ${sent.length} crash reports and a source map for bundle ${sha256.slice(0, 12)}.`);
  return sent;
}

async function save(part: Record<string, unknown>) {
  const path = args.out;
  if (!path) return;
  const current = await readFile(path, "utf8").then((text) => JSON.parse(text) as Record<string, unknown>, () => ({}));
  await writeFile(path, `${JSON.stringify({ ...current, ...part }, null, 2)}\n`);
}

if (phase === "ship") await ship();
else if (phase === "devices") await devices();
else throw new Error("Usage: bun scripts/simulate-local.ts ship|devices --cloud … (see the header).");
