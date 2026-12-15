import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BuildResult } from "../../src/core/types.ts";
import { iosProvider } from "../../src/ios/index.ts";
import {
  appList,
  expectKeyByPath,
  FakeRunner,
  FakeSecretStore,
  fixture,
  keyRef,
  ok,
  testKey,
} from "./fixtures.ts";

let root: string;
let artifact: BuildResult;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nitro-ship-ios-asc-test-"));
  artifact = {
    platform: "ios",
    artifactPath: join(root, "NitroUI.ipa"),
    version: "",
    buildNumber: "",
  };
  await writeFile(artifact.artifactPath, "fake IPA");
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

const appArgs = ["apps", "list", "--bundle-id", "com.example.nitroui", "--output", "json"];
const profileArgs = () => [
  "ipa-info", "--path", artifact.artifactPath, "--include-profile", "--output", "json",
];
const storeIpa = () => ok('{"profile":{"profileType":"app-store"}}');
const nextArgs = [
  "builds",
  "next-build-number",
  "--app",
  "1234567890",
  "--version",
  "1.0.0",
  "--platform",
  "IOS",
  "--processing-state",
  "all",
  "--output",
  "json",
];
const bundleSettings = (settings: Record<string, string>) =>
  ok(
    JSON.stringify([
      {
        buildSettings: {
          PRODUCT_BUNDLE_IDENTIFIER: "com.example.nitroui.widget",
          CURRENT_PROJECT_VERSION: "23",
        },
      },
      { buildSettings: { PRODUCT_BUNDLE_IDENTIFIER: "com.example.nitroui", ...settings } },
    ]),
  );

test.each(["1", "1.0", "1.0.0"])("asks asc for the next build number for version %s", async (version) => {
  const runner = new FakeRunner(({ args }) =>
    args[0] === "apps"
      ? appList()
      : ok('{"latestObservedBuildNumber":"13","nextBuildNumber":"14"}'),
  );
  const secrets = new FakeSecretStore();
  const ctx = fixture(root, runner, secrets);
  ctx.config.app.version = version;
  expect(await iosProvider.nextBuildNumber(ctx)).toBe("14");
  expect(runner.calls.map(({ command, args }) => [command, ...args])).toEqual([
    ["asc", ...appArgs],
    ["asc", ...nextArgs.map((arg) => arg === "1.0.0" ? version : arg)],
  ]);
  expect(secrets.reads).toEqual([keyRef]);
});

test("uses CURRENT_PROJECT_VERSION after a SwiftPM preamble when asc has no observed builds", async () => {
  const runner = new FakeRunner(({ args }) => {
    if (args[0] === "apps") return appList();
    if (args[0] === "builds") return ok('{"latestObservedBuildNumber":null,"nextBuildNumber":"1"}');
    const settings = bundleSettings({ CURRENT_PROJECT_VERSION: "7" });
    return ok(`Command line invocation: xcodebuild [options]\nResolve Package Graph\n${settings.stdout}`);
  });
  const ctx = fixture(root, runner);
  expect(await iosProvider.nextBuildNumber(ctx)).toBe("7");
  expect(runner.calls.map(({ command, args }) => [command, ...args])).toEqual([
    ["asc", ...appArgs],
    ["asc", ...nextArgs],
    [
      "xcodebuild",
      "-project",
      join(root, "ios/NitroUI.xcodeproj"),
      "-scheme",
      "NitroUI",
      "-configuration",
      "Release",
      "-destination",
      "generic/platform=iOS",
      "-skipPackageUpdates",
      "-showBuildSettings",
      "-json",
    ],
  ]);
});

test("preserves the project build number without store access when autoIncrement is false", async () => {
  const runner = new FakeRunner(() => bundleSettings({ CURRENT_PROJECT_VERSION: "8" }));
  const secrets = new FakeSecretStore();
  const ctx = fixture(root, runner, secrets);
  ctx.profile.autoIncrement = false;
  expect(await iosProvider.nextBuildNumber(ctx)).toBe("8");
  expect(runner.calls.map(({ command }) => command)).toEqual(["xcodebuild"]);
  expect(secrets.reads).toEqual([]);
});

test("stops automatic number allocation when App Store Connect is unavailable", async () => {
  const runner = new FakeRunner(({ args }) =>
    args[0] === "apps" ? appList() : { code: 3, stdout: "", stderr: "unauthorized" },
  );
  await expect(iosProvider.nextBuildNumber(fixture(root, runner))).rejects.toThrow(
    "nitro-ship doctor --platform ios",
  );
  expect(runner.calls.map(({ command }) => command)).toEqual(["asc", "asc"]);
});

test("uploads the IPA, waits for processing and assigns groups while skipping internal groups", async () => {
  const runner = new FakeRunner(({ args }) => {
    if (args[0] === "ipa-info") return storeIpa();
    if (args[0] === "apps") return appList();
    if (args[1] === "add-groups" && !args.includes("--skip-internal")) {
      return { code: 1, stdout: "", stderr: "cannot add build to an internal beta group" };
    }
    return args[1] === "upload" ? ok('{"buildId":"01234567-89ab-cdef-0123-456789abcdef"}') : ok();
  });
  const secrets = new FakeSecretStore();
  const result = await iosProvider.submit(fixture(root, runner, secrets), artifact);
  expect(result).toEqual({
    platform: "ios",
    message: "Processed and available in TestFlight. Requested assignment to configured external groups.",
    url: "https://appstoreconnect.apple.com/apps/1234567890/testflight/ios",
  });
  expect(runner.calls.map(({ command, args }) => [command, ...args])).toEqual([
    ["asc", ...profileArgs()],
    ["asc", ...appArgs],
    [
      "asc",
      "builds",
      "upload",
      "--app",
      "1234567890",
      "--ipa",
      artifact.artifactPath,
      "--platform",
      "IOS",
      "--wait",
      "--output",
      "json",
    ],
    [
      "asc",
      "builds",
      "add-groups",
      "--build-id",
      "01234567-89ab-cdef-0123-456789abcdef",
      "--group",
      "Internal Testers,QA",
      "--skip-internal",
      "--output",
      "json",
    ],
  ]);
  expect(runner.calls.every(({ args }) => args.every((value) => !value.includes(testKey)))).toBe(
    true,
  );
  for (const call of runner.calls.slice(1)) {
    expect(call.options?.quiet).toBe(true);
    expectKeyByPath(call);
  }
  expect(secrets.reads).toEqual([keyRef]);
});

test("skip-wait uploads without requesting processing or group changes", async () => {
  const runner = new FakeRunner(({ args }) => (args[0] === "ipa-info" ? storeIpa() : ok()));
  const ctx = fixture(root, runner);
  ctx.ios = { ...ctx.ios!, appStoreConnect: { ...ctx.ios!.appStoreConnect, appId: "1234567890" } };
  const result = await iosProvider.submit(ctx, artifact, { skipWait: true });
  expect(result.message).toMatch(/assign groups when the build is ready/);
  expect(runner.calls.map(({ args }) => args)).toEqual([
    profileArgs(),
    [
      "builds",
      "upload",
      "--app",
      "1234567890",
      "--ipa",
      artifact.artifactPath,
      "--platform",
      "IOS",
      "--output",
      "json",
    ],
  ]);
});

test("does not add groups if processing fails or the upload receipt has no build ID", async () => {
  for (const uploadResult of [ok("{}"), { code: 1, stdout: "", stderr: "processing failed" }]) {
    const runner = new FakeRunner(({ args }) => {
      if (args[0] === "ipa-info") return storeIpa();
      return args[0] === "apps" ? appList() : uploadResult;
    });
    await expect(iosProvider.submit(fixture(root, runner), artifact)).rejects.toThrow(
      /(?:TestFlight before retrying|existing upload before retrying)/,
    );
    expect(runner.calls.map(({ args }) => args[1])).toEqual(["--path", "list", "upload"]);
  }
});

test("skips TestFlight for an internal artifact without reading credentials", async () => {
  const runner = new FakeRunner();
  const secrets = new FakeSecretStore();
  const ctx = fixture(root, runner, secrets);
  ctx.profile.distribution = "internal";
  expect((await iosProvider.submit(ctx, artifact)).message).toContain("Skipped TestFlight");
  expect(runner.calls).toEqual([]);
  expect(secrets.reads).toEqual([]);
});

test("rejects an ad-hoc IPA even when submitted with a store profile", async () => {
  const runner = new FakeRunner(() => ok('{"profile":{"profileType":"ad-hoc"}}'));
  const secrets = new FakeSecretStore();
  await expect(iosProvider.submit(fixture(root, runner, secrets), artifact)).rejects.toThrow(
    "TestFlight requires an App Store Connect IPA",
  );
  expect(runner.calls.map(({ args }) => args)).toEqual([profileArgs()]);
  expect(secrets.reads).toEqual([]);
});

test("checks configured app ownership and marks doctor store checks as networked", async () => {
  await mkdir(join(root, "ios/NitroUI.xcodeproj"), { recursive: true });
  const runner = new FakeRunner(({ command, args }) => {
    if (command === "xcode-select") return ok("/Applications/Xcode.app/Contents/Developer\n");
    if (command === "security") return ok("0 valid identities found");
    if (args.includes("-list"))
      return ok('Resolved source packages: local {package}\nScheme listing: {"project":{"schemes":["NitroUI"]}}');
    if (args[0] === "apps") return appList();
    return ok("tool present");
  });
  const ctx = fixture(root, runner);
  const checks = await iosProvider.doctor(ctx);
  expect(checks.every(({ ok }) => ok)).toBe(true);
  expect(checks.find(({ name }) => name === "Distribution signing")?.message).toContain(
    "-allowProvisioningUpdates",
  );
  expect(runner.calls.map(({ command, args }) => [command, ...args])).toEqual([
    ["xcode-select", "--print-path"],
    ["xcodebuild", "-version"],
    ["nitro-ui", "--help"],
    [
      "xcodebuild",
      "-project",
      join(root, "ios/NitroUI.xcodeproj"),
      "-list",
      "-json",
      "-skipPackageUpdates",
    ],
    ["security", "find-identity", "-v", "-p", "codesigning"],
    ["asc", "version"],
    ["asc", "auth", "status", "--validate", "--output", "json"],
    ["asc", ...appArgs],
  ]);
  runner.calls.length = 0;
  ctx.dryRun = true;
  expect(
    (await iosProvider.doctor(ctx)).find(({ name }) => name.includes("(network)"))?.message,
  ).toContain("Skipped");
  expect(runner.calls.filter(({ command }) => command === "asc").map(({ args }) => args)).toEqual([
    ["version"],
  ]);
});

test("uses a 1Password reference directly and configures individual key authentication", async () => {
  const runner = new FakeRunner(({ args }) => (args[0] === "ipa-info" ? storeIpa() : ok()));
  const secrets = new FakeSecretStore();
  const ctx = fixture(root, runner, secrets);
  const ref = { op: "op://test/store/key" };
  ctx.ios = {
    ...ctx.ios!,
    appStoreConnect: { appId: "1234567890", apiKey: { keyId: "KEY1234567", privateKey: ref } },
  };
  await iosProvider.credentials(ctx, { interactive: false });
  expect(secrets.reads).toEqual([ref]);
  expect(secrets.writes).toEqual([]);
  await iosProvider.submit(ctx, artifact, { skipWait: true });
  expect(runner.calls[1].options?.env).toMatchObject({
    ASC_KEY_TYPE: "individual",
    ASC_ISSUER_ID: "",
    ASC_PROFILE: "",
  });
});
