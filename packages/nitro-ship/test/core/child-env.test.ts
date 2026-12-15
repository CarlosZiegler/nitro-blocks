import { afterEach, expect, test } from "bun:test";
import { chmod, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { main } from "../../src/cli.ts";
import { childEnv, protectSecretEnv, secretEnvNames } from "../../src/core/child-env.ts";
import type { Providers } from "../../src/core/providers.ts";
import type { PlatformProvider, ShipConfig } from "../../src/core/types.ts";
import { gitInfo } from "../../src/cloud/reporter.ts";
import { prepareReleaseNotes } from "../../src/ota/changelog.ts";
import { defaultBundler } from "../../src/ota/bundle.ts";
import { captureOutput, inTemp } from "./support.ts";

// Synthetic values only. Each name is referenced as { "env": NAME } by the config below.
const secrets: Record<string, string> = {
  NS_TEST_KEYSTORE_PATH: "synthetic-keystore-path-7f3a",
  NS_TEST_STORE_PASSWORD: "synthetic-store-password-7f3a",
  NS_TEST_KEY_PASSWORD: "synthetic-key-password-7f3a",
  NS_TEST_PLAY_JSON: "synthetic-play-json-7f3a",
  NS_TEST_ASC_KEY: "synthetic-asc-key-7f3a",
  NITRO_CLOUD_TOKEN: "synthetic-cloud-token-7f3a",
  NITRO_OTA_ADMIN_TOKEN: "synthetic-ota-token-7f3a",
};
const saved = new Map(Object.keys(secrets).map((name) => [name, process.env[name]]));
const savedPath = process.env.PATH;

afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  process.env.PATH = savedPath;
  protectSecretEnv();
});

const config: ShipConfig = {
  app: { name: "NitroUI", version: "1.0" },
  ios: {
    project: "ios/App.xcodeproj",
    scheme: "App",
    bundleIdentifier: "com.example.nitroui",
    appStoreConnect: { apiKey: { keyId: "KEY", privateKey: { env: "NS_TEST_ASC_KEY" } } },
  },
  android: {
    projectDir: "android",
    applicationId: "com.example.nitroui",
    keystore: {
      path: { env: "NS_TEST_KEYSTORE_PATH" },
      storePassword: { env: "NS_TEST_STORE_PASSWORD" },
      keyAlias: "upload",
      keyPassword: { env: "NS_TEST_KEY_PASSWORD" },
    },
    play: { serviceAccount: { env: "NS_TEST_PLAY_JSON" } },
  },
  profiles: { production: { distribution: "store", env: { NS_TEST_PUBLIC: "visible" } } },
};

function expectClean(environment: string) {
  for (const [name, value] of Object.entries(secrets)) {
    expect(environment).not.toContain(`${name}=`);
    expect(environment).not.toContain(value);
  }
}

test("secretEnvNames finds every env reference in the config", () => {
  expect(secretEnvNames(config).sort()).toEqual([
    "NS_TEST_ASC_KEY",
    "NS_TEST_KEYSTORE_PATH",
    "NS_TEST_KEY_PASSWORD",
    "NS_TEST_PLAY_JSON",
    "NS_TEST_STORE_PASSWORD",
  ]);
  // Plain profile environment maps are not secret references.
  expect(secretEnvNames({ profiles: { a: { env: { PUBLIC: "x", OTHER: "y" } } } })).toEqual([]);
});

test("childEnv drops reserved and configured secret variables and keeps the rest", () => {
  Object.assign(process.env, secrets);
  protectSecretEnv();
  expect(childEnv().NS_TEST_PLAY_JSON).toBe(secrets.NS_TEST_PLAY_JSON);
  expect(childEnv().NITRO_CLOUD_TOKEN).toBeUndefined();
  protectSecretEnv(config);
  const env = childEnv();
  for (const name of Object.keys(secrets)) expect(env[name]).toBeUndefined();
  expect(env.PATH).toBe(process.env.PATH);
});

test("no process nitro-ship spawns receives a secret variable", () =>
  inTemp(async (root) => {
    Object.assign(process.env, secrets);
    // Fake git and bun record the environment they were started with.
    const bin = join(root, "bin");
    const dumps = join(root, "dumps");
    await mkdir(bin);
    await mkdir(dumps);
    for (const tool of ["git", "bun"]) {
      const script = join(bin, tool);
      await writeFile(script, `#!/bin/sh\nenv > "${dumps}/${tool}-$$.env"\nexit 1\n`);
      await chmod(script, 0o700);
    }

    const runnerDumps: string[] = [];
    const record = async (ctx: Parameters<PlatformProvider["build"]>[0]) => {
      const result = await ctx.runner.run("/usr/bin/env", [], { quiet: true });
      runnerDumps.push(result.stdout);
    };
    const provider = (platform: "ios" | "android"): PlatformProvider => ({
      platform,
      async doctor() {
        return [];
      },
      async credentials() {},
      async nextBuildNumber(ctx) {
        // Before any secret is read: the variables must already be gone.
        await record(ctx);
        return "1";
      },
      async build(ctx, { buildNumber }) {
        // A configured secret read mid-run stays out of later children too.
        await ctx.secrets.get({ env: "NS_TEST_PLAY_JSON" });
        await record(ctx);
        process.env.PATH = `${bin}:${savedPath}`;
        try {
          await gitInfo(ctx.root);
          await prepareReleaseNotes(ctx.root, { changelogFromGit: true }, {});
          await defaultBundler()
            .bundle({ root: ctx.root, entry: "index.ts", platform, workDir: ctx.workDir, reactCompiler: false, plugins: [] })
            .catch(() => undefined);
        } finally {
          process.env.PATH = savedPath;
        }
        const artifactPath = join(ctx.workDir, platform === "ios" ? "App.ipa" : "App.aab");
        await writeFile(artifactPath, "synthetic");
        return { platform, artifactPath, version: "1.0", buildNumber };
      },
      async submit() {
        return { platform, message: "Synthetic submission." };
      },
    });
    const providers: Providers = { ios: provider("ios"), android: provider("android") };
    const { output } = captureOutput();

    for (const platform of ["android", "ios"]) {
      expect(
        await main(["build", "--platform", platform, "--json"], {
          root,
          providers,
          output,
          interactive: false,
          loadConfig: async () => structuredClone(config),
          env: {},
          cloud: {
            fetch: async () => {
              throw new Error("No network in tests.");
            },
          },
        }),
      ).toBe(0);
    }

    expect(runnerDumps).toHaveLength(4);
    for (const dump of runnerDumps) {
      expect(dump).toContain("PATH=");
      expect(dump).toContain("NS_TEST_PUBLIC=visible");
      expectClean(dump);
    }
    const files = await readdir(dumps);
    expect(files.some((file) => file.startsWith("git-"))).toBe(true);
    expect(files.some((file) => file.startsWith("bun-"))).toBe(true);
    for (const file of files) expectClean(await readFile(join(dumps, file), "utf8"));
  }));

test("every module that starts a process passes the sanitized environment", async () => {
  const source = join(import.meta.dir, "../../src");
  const files = (await readdir(source, { recursive: true })).filter((file) => file.endsWith(".ts"));
  const spawning: string[] = [];
  for (const file of files) {
    const text = await readFile(join(source, file), "utf8");
    if (!text.includes('from "node:child_process"')) continue;
    spawning.push(file);
    // Process starts: spawn(command|hermesc, …) and the promisified execFile wrappers with a tool name.
    const calls = text.match(/\b(?:spawn\((?:command|hermesc)|(?:run|exec|execFileAsync)\("[a-z]+")[\s\S]*?\}/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toMatch(/env: (?:childEnv\(\)|\{ \.\.\.inheritedEnv)/);
  }
  expect(spawning.sort()).toEqual([
    "cloud/reporter.ts",
    "core/runner.ts",
    "ota/bundle-sdk.ts",
    "ota/bundle.ts",
    "ota/changelog.ts",
  ]);
});
