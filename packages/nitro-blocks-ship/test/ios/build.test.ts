import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { iosProvider } from "../../src/ios/index.ts";
import { FakeRunner, FakeSecretStore, fixture, keyRef, ok } from "./fixtures.ts";

let root: string;
let workDir: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nitro-ship-ios-build-test-"));
  workDir = join(root, "scratch");
  await mkdir(workDir);
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

test("archives once, signs both commands with the temporary team key, and copies the exported IPA", async () => {
  const secrets = new FakeSecretStore();
  const changes = {
    keyPath: "",
    keyMode: 0,
    exportKeyPath: "",
    plist: "",
  };
  const runner = new FakeRunner(async ({ args }) => {
    if (args[0] === "archive") {
      changes.keyPath = args[args.indexOf("-authenticationKeyPath") + 1];
      changes.keyMode = (await stat(changes.keyPath)).mode & 0o777;
    } else {
      changes.exportKeyPath = args[args.indexOf("-authenticationKeyPath") + 1];
      changes.plist = await readFile(join(workDir, "ExportOptions.plist"), "utf8");
      await mkdir(join(workDir, "export"));
      await writeFile(join(workDir, "export", "NitroUI.ipa"), "fake archive");
    }
    return ok();
  });
  const ctx = fixture(root, runner, secrets);
  const artifact = await iosProvider.build(ctx, { buildNumber: "42" });
  expect(artifact).toEqual({
    platform: "ios",
    artifactPath: join(root, "build/nitro-ship/ios-1.0.0-42.ipa"),
    version: "1.0.0",
    buildNumber: "42",
  });
  expect(await readFile(artifact.artifactPath, "utf8")).toBe("fake archive");
  expect(changes.keyPath).toMatch(/ios-key-[^/]+\/AuthKey\.p8$/);
  expect(changes.exportKeyPath).toBe(changes.keyPath);
  expect(changes.keyMode).toBe(0o600);
  await expect(stat(changes.keyPath)).rejects.toThrow();
  expect(secrets.reads).toEqual([keyRef]);
  expect(changes.plist).toContain("<key>method</key><string>app-store-connect</string>");
  expect(changes.plist).toContain("<key>teamID</key><string>ABCD123456</string>");
  expect(changes.plist).toContain("<key>uploadSymbols</key><true/>");
  expect(changes.plist).toContain("<key>signingStyle</key><string>automatic</string>");
  expect(changes.plist).toContain("<key>destination</key><string>export</string>");
  expect(changes.plist).toContain("<key>manageAppVersionAndBuildNumber</key><false/>");

  const auth = [
    "-authenticationKeyPath",
    changes.keyPath,
    "-authenticationKeyID",
    "KEY1234567",
    "-authenticationKeyIssuerID",
    "00000000-0000-4000-8000-000000000001",
  ];
  const options = { cwd: root, env: { EXAMPLE_BUILD: "production" } };
  expect(runner.calls).toEqual([
    {
      command: "xcodebuild",
      args: [
        "archive",
        "-project",
        join(root, "ios/NitroUI.xcodeproj"),
        "-scheme",
        "NitroUI",
        "-configuration",
        "Release",
        "-destination",
        "generic/platform=iOS",
        "-archivePath",
        join(workDir, "App.xcarchive"),
        "MARKETING_VERSION=1.0.0",
        "CURRENT_PROJECT_VERSION=42",
        "DEVELOPMENT_TEAM=ABCD123456",
        "-allowProvisioningUpdates",
        ...auth,
      ],
      options,
    },
    {
      command: "xcodebuild",
      args: [
        "-exportArchive",
        "-archivePath",
        join(workDir, "App.xcarchive"),
        "-exportPath",
        join(workDir, "export"),
        "-exportOptionsPlist",
        join(workDir, "ExportOptions.plist"),
        "-allowProvisioningUpdates",
        ...auth,
      ],
      options,
    },
  ]);
});

test("removes the key and stops before export if archive fails", async () => {
  const runner = new FakeRunner(() => ({ code: 65, stdout: "", stderr: "signing failed" }));
  await expect(iosProvider.build(fixture(root, runner), { buildNumber: "42" })).rejects.toThrow(
    "Check Xcode automatic signing",
  );
  expect(runner.calls.map(({ args }) => args[0])).toEqual(["archive"]);
  expect(await readdir(workDir)).toEqual([]);
});

test("exports an internal IPA for release testing without replacing the store IPA", async () => {
  const runner = new FakeRunner(async ({ args }) => {
    if (args[0] === "-exportArchive") {
      const plist = await readFile(join(workDir, "ExportOptions.plist"), "utf8");
      expect(plist).toContain("<key>method</key><string>release-testing</string>");
      await mkdir(join(workDir, "export"));
      await writeFile(join(workDir, "export", "NitroUI.ipa"), "fake archive");
    }
    return ok();
  });
  const ctx = fixture(root, runner);
  ctx.profile.distribution = "internal";
  const artifact = await iosProvider.build(ctx, { buildNumber: "42" });
  expect(artifact.artifactPath).toBe(join(root, "build/nitro-ship/ios-internal-1.0.0-42.ipa"));
});

test("dry-run resolves a workspace team in the plan without reading a secret or writing files", async () => {
  const runner = new FakeRunner();
  const secrets = new FakeSecretStore();
  const ctx = fixture(root, runner, secrets);
  ctx.ios = { ...ctx.ios!, teamId: undefined, project: "ios/NitroUI.xcworkspace" };
  ctx.dryRun = true;
  await iosProvider.build(ctx, { buildNumber: "42" });
  expect(runner.calls.map(({ args }) => args[0])).toEqual([
    "-workspace",
    "archive",
    "-exportArchive",
  ]);
  expect(runner.calls[0].args).toEqual([
    "-workspace",
    join(root, "ios/NitroUI.xcworkspace"),
    "-scheme",
    "NitroUI",
    "-configuration",
    "Release",
    "-destination",
    "generic/platform=iOS",
    "-skipPackageUpdates",
    "-showBuildSettings",
    "-json",
  ]);
  expect(runner.calls[1].args).toContain("DEVELOPMENT_TEAM=<ios-team-id>");
  expect(secrets.reads).toEqual([]);
  expect(await readdir(root)).toEqual(["scratch"]);
  expect(await readdir(workDir)).toEqual([]);
});
