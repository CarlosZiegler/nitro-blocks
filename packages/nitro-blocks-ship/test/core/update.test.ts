import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  fallbackDescriptor,
  hbcSha256,
  readHbcVersion,
  runtimeFingerprint,
  sha256Hex,
  syntheticHbc,
  verifyEnvelope,
} from "../../../nitro-ota-publish/src/index.ts";
import { utf8 } from "../../../nitro-ota-publish/src/bytes.ts";
import { cohortBucket } from "../../../nitro-ota-server/src/cohort.ts";
import { createMemoryBucket, handle, type Env } from "../../../nitro-ota-server/src/index.ts";
import { main } from "../../src/cli.ts";
import { parseConfig } from "../../src/core/config.ts";
import { withContext } from "../../src/core/context.ts";
import { recordStoreBuild, type StoreBuildRecord } from "../../src/ota/registry.ts";
import { readZipEntries, writeDeflatedZip, writeStoredZip } from "../../src/ota/zip.ts";
import type { Providers } from "../../src/core/providers.ts";
import type { PlatformProvider } from "../../src/core/types.ts";
import type { BytecodeBundler } from "../../src/ota/bundle.ts";
import { captureOutput, exampleRoot, fakeRunner, fakeSecrets, inTemp, log, testGit } from "./support.ts";

const appId = "dev.example.ota";
const publicKey = "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k";
const keyFile = fileURLToPath(
  new URL("../../../nitro-ota-publish/test/fixtures/test-key.json", import.meta.url),
);
const frameworkId = sha256Hex(utf8("framework-v1"));
const otherFrameworkId = sha256Hex(utf8("framework-v2"));

const config = {
  app: { name: "Example", version: "1.2.3" },
  ios: { project: "ios/App.xcodeproj", scheme: "App", bundleIdentifier: appId },
  android: { projectDir: "android", applicationId: appId },
  profiles: { production: { distribution: "store" } },
};

function serverEnv(token: string): Env {
  return {
    OTA: createMemoryBucket(),
    ADMIN_TOKEN: token,
    TRUSTED_PUBLIC_KEYS: JSON.stringify({ "test-2026-12": publicKey }),
  };
}

function bundler(id: string, version = 100, assets: string[] = []): BytecodeBundler {
  return {
    async bundle() {
      const bytes = syntheticHbc(version, id, utf8("app-js"));
      return { bytes, frameworkId: id, hbcVersion: version, referencedAssets: assets };
    },
  };
}

function storeBytes(id = frameworkId, version = 100): Uint8Array {
  return syntheticHbc(version, id, utf8("store"));
}

function storeRecord(overrides: Partial<StoreBuildRecord> = {}): StoreBuildRecord {
  const bytes = storeBytes(overrides.frameworkId ?? frameworkId, overrides.hbcVersion ?? 100);
  const hash = hbcSha256(bytes);
  const descriptor = fallbackDescriptor({
    appId,
    platform: overrides.platform ?? "ios",
    frameworkId: overrides.frameworkId ?? frameworkId,
    hbcVersion: overrides.hbcVersion ?? 100,
  });
  return {
    schema: 1,
    appId,
    platform: "ios",
    profile: "production",
    version: "1.2.3",
    buildNumber: "7",
    artifactPath: "/tmp/unused.ipa",
    frameworkId,
    hbcVersion: 100,
    runtimeFingerprint: runtimeFingerprint(descriptor),
    descriptorSource: "hbc-header",
    embeddedSha256: hash.sha256,
    embeddedSize: hash.size,
    recordedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

async function writeApp(root: string): Promise<void> {
  await writeFile(join(root, "nitro-ship.json"), `${JSON.stringify(config, null, 2)}\n`);
}

async function writeRegistry(root: string, builds: StoreBuildRecord[]): Promise<void> {
  const directory = join(root, ".nitro-ship", "ota-registry");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "production.json"), `${JSON.stringify({ schema: 1, builds }, null, 2)}\n`);
}

test("OTA matches store bytecode with an app.json bundler plugin", () =>
  inTemp(async (root) => {
    await writeApp(root);
    await symlink(join(exampleRoot, "node_modules"), join(root, "node_modules"), "dir");
    await writeFile(join(root, "package.json"), "{}");
    await writeFile(join(root, "app.json"), JSON.stringify({
      name: "Example",
      entry: "entry.ts",
      bundler: { plugins: [["./plugin.ts", { label: "plugin-active" }]] },
    }));
    await writeFile(join(root, "entry.ts"), 'console.log("placeholder");');
    await writeFile(join(root, "plugin.ts"), `
      export default ({ platform, mode }, { label }) => ({
        name: "test-plugin",
        transform(code) {
          return { code: code.replace("placeholder", [label, platform, mode].join("-")), map: null };
        },
      });
    `);
    execFileSync("bun", [
      "node_modules/nitro-ui-cli/src/cli.ts", "bundle", "--release", "--platform", "android",
      "--output", "store.hbc", "--static-framework-output", "framework.c",
      "--android-assets-dir", "assets", "--sourcemap-output", "store.map",
    ], { cwd: root });
    const store = await readFile(join(root, "store.hbc"));
    expect(store.includes("plugin-active-android-production")).toBe(true);
    const framework = await readFile(join(root, "framework.c"), "utf8");
    const id = framework.match(/frameworkId: ([a-f0-9]{64})/)![1];
    await writeRegistry(root, [storeRecord({
      platform: "android", frameworkId: id, hbcVersion: readHbcVersion(store),
    })]);

    const { output, stdout } = captureOutput();
    const code = await main(["update", "--platform", "android", "--channel", "production", "--rollout", "25", "--dry-run", "--json"], {
      root, output, env: {}, runner: fakeRunner().runner, secrets: fakeSecrets(),
    });
    expect(code, stdout.join("")).toBe(0);
    expect(JSON.parse(stdout.join("")).result.bundle).toMatchObject(hbcSha256(store));
  }), 30_000);

test("dry-run compares bytecode and does not upload", () =>
  inTemp(async (root) => {
    await writeApp(root);
    const target = storeRecord();
    await writeRegistry(root, [target]);
    let fetched = false;
    const { output, stdout } = captureOutput();
    const code = await main(["update", "--platform", "ios", "--channel", "production", "--rollout", "25", "--dry-run", "--json"], {
      root,
      output,
      env: {},
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
      ota: {
        bundle: bundler(frameworkId),
        fetch: () => {
          fetched = true;
          return Promise.reject(new Error("dry-run contacted the server"));
        },
      },
    });
    const body = JSON.parse(stdout.join("")) as { ok: boolean; result: { uploaded: boolean; compatible: boolean; target: { runtimeFingerprint: string }; bundle: { frameworkId: string } } };
    expect(code).toBe(0);
    expect(fetched).toBe(false);
    expect(body.result.uploaded).toBe(false);
    expect(body.result.compatible).toBe(true);
    expect(body.result.target.runtimeFingerprint).toBe(target.runtimeFingerprint);
    expect(body.result.bundle.frameworkId).toBe(frameworkId);
    expect(await readFile(join(root, ".nitro-ship", "ota-registry", "production.json"), "utf8")).toContain(
      target.recordedAt,
    );
  }));

test("dry-run prints opted-in Git notes in plain text and JSON without contacting the server", () =>
  inTemp(async (root) => {
    const git = testGit(root);
    await writeApp(root);
    git.commit("feat: Preview update details");
    await writeRegistry(root, [storeRecord()]);
    const flags = ["update", "--platform", "ios", "--channel", "production", "--rollout", "25", "--dry-run"];
    const { output, stdout, stderr } = captureOutput();
    const dependencies = {
      root,
      output,
      env: {},
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
      ota: { bundle: bundler(frameworkId) },
    };
    expect(await main([...flags, "--changelog-from-git"], dependencies)).toBe(0);
    expect(stderr.join("")).toContain("Preview update details");
    expect(await main([...flags, "--changelog-from-git", "--json"], dependencies)).toBe(0);
    expect(JSON.parse(stdout.join("")).result.releaseNotes).toMatchObject({
      sourceCommit: git.run("rev-parse", "HEAD"),
      changelog: { features: ["Preview update details"] },
    });
    stdout.length = 0;
    expect(await main([...flags, "--json"], dependencies)).toBe(0);
    expect(JSON.parse(stdout.join("")).result.releaseNotes).toEqual({
      rollout: 25, version: "1.2.3", buildNumber: "7",
    });
  }));

test("recomputes signed Git notes from the winning release after a promotion conflict", () =>
  inTemp(async (root) => {
    const git = testGit(root);
    await writeApp(root);
    await writeRegistry(root, [storeRecord()]);
    const server = "http://127.0.0.1:8799";
    const token = "test-admin-token";
    const env = serverEnv(token);
    const channelUrl = `${server}/v1/admin/channels/${appId}/ios/production`;
    const worker = (input: string | URL, init?: RequestInit) => handle(new Request(String(input), init), env);
    const flags = [
      "update", "--platform", "ios", "--channel", "production", "--rollout", "100",
      "--changelog-from-git", "--json",
    ];
    const { output, stdout } = captureOutput();
    const dependencies = {
      root,
      output,
      env: { NITRO_OTA_KEY_FILE: keyFile, NITRO_OTA_ADMIN_TOKEN: token, NITRO_OTA_SERVER: server },
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
      ota: { bundle: bundler(frameworkId), fetch: worker },
    };
    git.commit("feat: Initial update");
    expect(await main(flags, dependencies)).toBe(0);
    const staleChannel = await worker(channelUrl, { headers: { authorization: `Bearer ${token}` } });
    expect(staleChannel.status).toBe(200);
    await writeFile(join(root, "navigation.ts"), "second");
    git.commit("fix: Restore navigation");
    expect(await main(flags, dependencies)).toBe(0);
    await writeFile(join(root, "search.ts"), "third");
    git.commit("perf: Speed up search");

    let channelReads = 0;
    const attemptedNotes: unknown[] = [];
    stdout.length = 0;
    expect(await main(flags, {
      ...dependencies,
      ota: {
        ...dependencies.ota,
        async fetch(input, init) {
          if (String(input) === channelUrl && init?.method === "GET" && ++channelReads === 1) {
            return staleChannel;
          }
          if (String(input).includes("/admin/envelopes/") && init?.method === "PUT") {
            const envelope = JSON.parse(String(init.body));
            const manifest = JSON.parse(Buffer.from(envelope.manifest, "base64url").toString("utf8"));
            attemptedNotes.push(manifest.metadata.changelog);
          }
          return worker(input, init);
        },
      },
    })).toBe(0);
    expect(channelReads).toBe(2);
    expect(attemptedNotes).toEqual([
      { fixes: ["Restore navigation"], performance: ["Speed up search"] },
      { performance: ["Speed up search"] },
    ]);
    expect(JSON.parse(stdout.join("")).result).toMatchObject({
      sequence: 3,
      releaseNotes: { changelog: { performance: ["Speed up search"] } },
    });
  }));

test("refuses a framework id, bytecode version, or asset the store binary does not have", () =>
  inTemp(async (root) => {
    await writeApp(root);
    await writeRegistry(root, [storeRecord({ nativeAssets: ["icon"] })]);
    const { output, stdout } = captureOutput();
    const base = ["update", "--platform", "ios", "--channel", "production", "--rollout", "100", "--json"];
    const dependencies = {
      root,
      output,
      env: {},
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
    };
    expect(await main(base, { ...dependencies, ota: { bundle: bundler(otherFrameworkId) } })).toBe(1);
    expect(stdout.join("")).toContain(otherFrameworkId);
    expect(stdout.join("")).toContain(frameworkId);
    stdout.length = 0;
    expect(await main(base, { ...dependencies, ota: { bundle: bundler(frameworkId, 99) } })).toBe(1);
    expect(stdout.join("")).toContain("hbcVersion 99");
    stdout.length = 0;
    expect(await main(base, { ...dependencies, ota: { bundle: bundler(frameworkId, 100, ["icon", "banner"]) } })).toBe(1);
    expect(stdout.join("")).toContain("asset banner");
  }));

test("selects an older fingerprint and publishes through the worker", () =>
  inTemp(async (root) => {
    await writeApp(root);
    const current = storeRecord();
    const older = storeRecord({
      frameworkId: otherFrameworkId,
      buildNumber: "3",
      recordedAt: "2026-01-01T00:00:00.000Z",
      runtimeFingerprint: runtimeFingerprint(
        fallbackDescriptor({ appId, platform: "ios", frameworkId: otherFrameworkId, hbcVersion: 100 }),
      ),
      embeddedSha256: hbcSha256(storeBytes(otherFrameworkId)).sha256,
      embeddedSize: hbcSha256(storeBytes(otherFrameworkId)).size,
    });
    await writeRegistry(root, [older, current]);
    await writeFile(join(root, "notes.txt"), "- Improve first launch\n- Repair search\n");
    const embedded = storeBytes(otherFrameworkId);
    const bytecode = join(root, "embedded.hbc");
    await writeFile(bytecode, embedded);
    const env = serverEnv("local-admin-token");
    const { output, stdout, stderr } = captureOutput();
    const dependencies = {
      root,
      output,
      env: {
        NITRO_OTA_KEY_FILE: keyFile,
        NITRO_OTA_ADMIN_TOKEN: "local-admin-token",
        NITRO_OTA_SERVER: "http://127.0.0.1:8799",
      },
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
      ota: {
        bundle: bundler(otherFrameworkId),
        fetch: (input: string | URL, init?: RequestInit) =>
          handle(new Request(typeof input === "string" ? input : input.toString(), init), env),
      },
    };
    const code = await main(
      [
        "update",
        "--platform",
        "ios",
        "--channel",
        "production",
        "--rollout",
        "10",
        "--fingerprint",
        older.runtimeFingerprint,
        "--message",
        "December release",
        "--changelog",
        "notes.txt",
        "--critical",
        "--json",
      ],
      dependencies,
    );
    expect(code).toBe(0);
    const published = JSON.parse(stdout.join("")) as {
      result: { sequence: number; updateId: string; uploaded: boolean; target: { runtimeFingerprint: string } };
    };
    expect(published.result.uploaded).toBe(true);
    expect(published.result.sequence).toBe(1);
    expect(published.result.target.runtimeFingerprint).toBe(older.runtimeFingerprint);

    const inside = await installWhere((bucket) => bucket < 10);
    const outside = await installWhere((bucket) => bucket >= 10);
    const matched = await latest(env, older.runtimeFingerprint, inside);
    const hidden = await latest(env, older.runtimeFingerprint, outside);
    const wrong = await latest(env, current.runtimeFingerprint, inside);
    expect(matched.status).toBe(200);
    expect(matched.headers.get("cache-control")).toBe("no-cache");
    expect(hidden.status).toBe(204);
    expect(wrong.status).toBe(204);
    const envelope = (await matched.json()) as { manifest: string; keyId: string; alg: "ed25519"; sig: string };
    const verdict = verifyEnvelope(envelope, {
      publicKeys: { "test-2026-12": publicKey },
      now: new Date(),
      runtimeFingerprint: older.runtimeFingerprint,
      highestSequence: 0,
      appId,
      platform: "ios",
      channel: "production",
    });
    expect(verdict.verdict).toBe("valid");
    expect(verdict.manifest?.updateId).toBe(published.result.updateId);
    expect(verdict.manifest?.frameworkId).toBe(otherFrameworkId);
    expect(verdict.manifest?.metadata).toMatchObject({
      message: "December release",
      critical: true,
      changelog: { other: ["Improve first launch", "Repair search"] },
    });
    expect(verdict.manifest?.metadata).not.toHaveProperty("sourceCommit");

    stderr.length = 0;
    const rolled = await main(
      [
        "update",
        "--platform",
        "ios",
        "--channel",
        "production",
        "--rollout",
        "100",
        "--fingerprint",
        older.runtimeFingerprint,
        "--rollback",
        "embedded",
        "--bytecode",
        bytecode,
      ],
      dependencies,
    );
    expect(rolled).toBe(0);
    const after = await latest(env, older.runtimeFingerprint, outside);
    expect(after.status).toBe(200);
    const rollbackEnvelope = (await after.json()) as { manifest: string; keyId: string; alg: "ed25519"; sig: string };
    const rollback = verifyEnvelope(rollbackEnvelope, {
      publicKeys: { "test-2026-12": publicKey },
      now: new Date(),
      runtimeFingerprint: older.runtimeFingerprint,
      highestSequence: 0,
      appId,
      platform: "ios",
      channel: "production",
    });
    expect(rollback.verdict).toBe("valid");
    expect(rollback.manifest?.rollback).toEqual({ to: "embedded" });
    expect(rollback.manifest?.launchAsset.sha256).toBe(hbcSha256(embedded).sha256);
    expect(rollback.manifest?.sequence).toBe(2);
    expect(stderr).toContain(
      `success  Published ios production sequence 2 (update ID: ${rollback.manifest?.updateId}).\n`,
    );
  }));

test("records a zip bytecode and stays silent for a non-zip artifact", () =>
  inTemp(async (root) => {
    await writeApp(root);
    const bytes = storeBytes();
    const ipa = join(root, "App.ipa");
    await writeFile(ipa, writeStoredZip([{ name: "Payload/App.app/main.hbc", data: bytes }]));
    const deflated = writeDeflatedZip([{ name: "base/assets/main.js", data: bytes }]);
    expect(readZipEntries(deflated)[0]?.data).toEqual(bytes);
    const parsed = parseConfig(JSON.parse(await readFile(join(root, "nitro-ship.json"), "utf8")));
    await withContext(
      { root, config: parsed, profileName: "production", runner: fakeRunner().runner, secrets: fakeSecrets(), log, dryRun: false },
      async (ctx) => {
        await recordStoreBuild(ctx, { platform: "ios", artifactPath: ipa, version: "1.2.3", buildNumber: "7" });
        const registry = JSON.parse(await readFile(join(root, ".nitro-ship", "ota-registry", "production.json"), "utf8")) as {
          builds: StoreBuildRecord[];
        };
        expect(registry.builds[0]?.descriptorSource).toBe("hbc-header");
        expect(registry.builds[0]?.frameworkId).toBe(frameworkId);
        expect(registry.builds[0]?.embeddedSha256).toBe(hbcSha256(bytes).sha256);
        const plain = join(root, "plain.ipa");
        await writeFile(plain, "synthetic release artifact");
        await recordStoreBuild(ctx, { platform: "android", artifactPath: plain, version: "1.2.3", buildNumber: "7" });
        const again = JSON.parse(await readFile(join(root, ".nitro-ship", "ota-registry", "production.json"), "utf8")) as {
          builds: StoreBuildRecord[];
        };
        expect(again.builds.map((entry) => entry.platform)).toEqual(["ios"]);
      },
    );
  }));

test("prefers the packaged runtime descriptor and checks its bytecode digest", () =>
  inTemp(async (root) => {
    await writeApp(root);
    const ipa = join(root, "App.ipa");
    const bytes = Buffer.concat([
      Buffer.from(storeBytes().slice(0, 12)),
      Buffer.from(`f${frameworkId}`),
    ]);
    const descriptor = { schema: 1, appId, platform: "ios", frameworkId, hbcVersion: 100 } as const;
    const resource = {
      descriptor,
      runtimeFingerprint: runtimeFingerprint(descriptor),
      embedded: hbcSha256(bytes),
      nativeAssets: ["icon"],
      entry: "src/index.tsx",
    };
    await writeFile(ipa + ".ota.json", "stale sidecar");
    const writeArtifact = () => writeFile(ipa, writeStoredZip([
      { name: "Payload/App.app/main.hbc", data: bytes },
      { name: "Payload/App.app/nitro-ota.json", data: utf8(JSON.stringify(resource)) },
    ]));
    await writeArtifact();
    const parsed = parseConfig(JSON.parse(await readFile(join(root, "nitro-ship.json"), "utf8")));
    await withContext(
      { root, config: parsed, profileName: "production", runner: fakeRunner().runner, secrets: fakeSecrets(), log, dryRun: false },
      async (ctx) => {
        const artifact = { platform: "ios" as const, artifactPath: ipa, version: "1.2.3", buildNumber: "7" };
        await recordStoreBuild(ctx, artifact);
        const registry = JSON.parse(await readFile(join(root, ".nitro-ship", "ota-registry", "production.json"), "utf8"));
        expect(registry.builds[0]).toMatchObject({
          descriptorSource: "descriptor",
          frameworkId,
          runtimeFingerprint: resource.runtimeFingerprint,
          embeddedSha256: resource.embedded.sha256,
          nativeAssets: ["icon"],
        });
        resource.embedded.sha256 = "ab".repeat(32);
        await writeArtifact();
        await expect(recordStoreBuild(ctx, artifact)).rejects.toThrow(/embedded sha256/);
      },
    );
  }));

test("a synthetic build artifact does not create an OTA registry", () =>
  inTemp(async (root) => {
    await writeApp(root);
    const { output } = captureOutput();
    const code = await main(["build", "--platform", "ios", "--json"], {
      root,
      output,
      env: {},
      providers: fakeProviders(),
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
    });
    expect(code).toBe(0);
    await expect(readFile(join(root, ".nitro-ship", "ota-registry", "production.json"), "utf8")).rejects.toThrow();
  }));

async function latest(env: Env, fingerprint: string, install: string): Promise<Response> {
  return handle(
    new Request(
      `http://127.0.0.1/v1/${appId}/ios/production/latest?fingerprint=${fingerprint}&install=${encodeURIComponent(install)}`,
    ),
    env,
  );
}

async function installWhere(accept: (bucket: number) => boolean): Promise<string> {
  for (let index = 0; index < 400; index++) {
    const install = `device-${index}`;
    if (accept(await cohortBucket(install))) return install;
  }
  throw new Error("No install id landed in the requested cohort.");
}

function fakeProviders(): Providers {
  function provider(platform: "ios" | "android"): PlatformProvider {
    return {
      platform,
      async doctor() {
        return [];
      },
      async credentials() {},
      async nextBuildNumber() {
        return "7";
      },
      async build(ctx, { buildNumber }) {
        const artifactPath = join(ctx.workDir, platform === "ios" ? "App.ipa" : "App.aab");
        await writeFile(artifactPath, "synthetic release artifact");
        return { platform, artifactPath, version: ctx.config.app.version, buildNumber };
      },
      async submit() {
        return { platform, message: "unused" };
      },
    };
  }
  return { ios: provider("ios"), android: provider("android") };
}
