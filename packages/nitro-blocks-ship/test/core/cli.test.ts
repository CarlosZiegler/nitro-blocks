import { expect, test } from "bun:test";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { main } from "../../src/cli.ts";
import { detectConfig, init } from "../../src/core/init.ts";
import type { Providers } from "../../src/core/providers.ts";
import type { PlannedCommand } from "../../src/core/runner.ts";
import type { Platform, PlatformProvider } from "../../src/core/types.ts";
import {
  captureOutput,
  copyNativeProjects,
  fakeRunner,
  fakeSecrets,
  inTemp,
} from "./support.ts";

const signingRef = { env: "SYNTHETIC_SIGNING" };
const artifactExtension = { ios: "ipa", android: "aab" };

function provider(platform: Platform): PlatformProvider {
  return {
    platform,
    async doctor() {
      return [
        {
          name: `${platform} signing`,
          ok: false,
          message: "Synthetic signing check failed.",
          fix: "Provide synthetic signing settings.",
        },
      ];
    },
    async credentials(ctx, { interactive }) {
      await ctx.runner.run("credential-fixture", [
        platform,
        interactive ? "interactive" : "non-interactive",
      ]);
      await ctx.secrets.set(signingRef, "synthetic-credential");
    },
    async nextBuildNumber(ctx) {
      await ctx.runner.run("build-number-fixture", [platform, String(ctx.profile.autoIncrement)]);
      return "23";
    },
    async build(ctx, { buildNumber }) {
      const file = join(ctx.workDir, `bundle-${platform}.js`);
      await ctx.runner.run(
        "nitro-ui",
        ["bundle", "--output", file, "--release", "--platform", platform],
        { cwd: ctx.root },
      );
      const artifactPath = join(ctx.workDir, `Example.${artifactExtension[platform]}`);
      if (!ctx.dryRun) await writeFile(artifactPath, "synthetic release artifact");
      return { platform, artifactPath, version: ctx.config.app.version, buildNumber };
    },
    async submit(ctx, artifact) {
      await ctx.runner.run("submit-fixture", [
        platform,
        artifact.artifactPath,
        artifact.version,
        artifact.buildNumber,
      ]);
      return { platform, message: "Synthetic submission." };
    },
  };
}

const providers: Providers = { ios: provider("ios"), android: provider("android") };

test("build reads an alternate config without changing the app directory", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    const config = await init(root, { force: false, dryRun: true });
    config.app.version = "2.3.4";
    await writeFile(join(root, "alt config.json"), JSON.stringify(config));
    const { output, stdout } = captureOutput();
    const fake = fakeRunner();
    const dependencies = { root, providers, output, runner: fake.runner, secrets: fakeSecrets() };

    expect(await main(["build", "--platform", "ios", "--config", "alt config.json", "--json"], dependencies)).toBe(0);
    expect(JSON.parse(stdout[0]).result.version).toBe("2.3.4");
    expect(fake.calls[1].options?.cwd).toBe(root);
    await expect(stat(join(root, "nitro-ship.json"))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await main(["build", "--platform", "ios", "--config", join(root, "missing.json"), "--json"], dependencies)).toBe(1);
    expect(JSON.parse(stdout[1]).error).toContain("Check --config.");
  }));

test("build preserves the temporary artifact for a later standalone submit", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const fake = fakeRunner();
    const { output, stdout } = captureOutput();
    const dependencies = { root, providers, output, runner: fake.runner, secrets: fakeSecrets() };

    expect(await main(["build", "--platform", "ios", "--json"], dependencies)).toBe(0);
    const { result } = JSON.parse(stdout[0]) as { result: { artifactPath: string } };
    expect(await readFile(result.artifactPath, "utf8")).toBe("synthetic release artifact");
    const bundlePath = fake.calls[1].args[2];
    await expect(stat(bundlePath)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await main(["submit", "--platform", "ios", "--json"], dependencies)).toBe(0);
    expect(fake.calls).toEqual([
      { command: "build-number-fixture", args: ["ios", "true"] },
      {
        command: "nitro-ui",
        args: ["bundle", "--output", bundlePath, "--release", "--platform", "ios"],
        options: { cwd: root },
      },
      { command: "submit-fixture", args: ["ios", result.artifactPath, "1.0.0", "23"] },
    ]);
    await writeFile(result.artifactPath, "another synthetic artifact with a different size");
    expect(await main(["submit", "--platform", "ios"], dependencies)).toBe(1);
    expect(fake.calls).toHaveLength(3);
  }));

test("submit explicit IPA and AAB paths with the actual artifact metadata", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const ipa = join(root, "Example build.ipa");
    const aab = join(root, "Example build.aab");
    await writeFile(ipa, "synthetic IPA");
    await writeFile(aab, "synthetic AAB");
    const fake = fakeRunner([
      { stdout: '{"bundleId":"com.example.nitroui","version":"4.0.2","buildNumber":"78"}' },
      {},
      {
        stdout:
          '<manifest xmlns:android="http://schemas.android.com/apk/res/android" android:versionCode="80" android:versionName="4.0.3" package="com.example.nitroui"></manifest>',
      },
      {},
      { stdout: '{"bundleId":"dev.example.different","version":"9.0.0","buildNumber":"9"}' },
    ]);
    const { output, stderr } = captureOutput();
    const dependencies = { root, providers, output, runner: fake.runner, secrets: fakeSecrets() };

    expect(
      await main(["submit", "--platform", "ios", "--path", "Example build.ipa"], dependencies),
    ).toBe(0);
    expect(await main(["submit", "--platform", "android", "--path", aab], dependencies)).toBe(0);
    expect(await main(["submit", "--platform", "ios", "--path", ipa], dependencies)).toBe(1);
    expect(stderr.join("")).toContain("dev.example.different does not match");
    expect(fake.calls).toEqual([
      {
        command: "asc",
        args: ["ipa-info", "--path", ipa, "--output", "json"],
        options: { quiet: true },
      },
      { command: "submit-fixture", args: ["ios", ipa, "4.0.2", "78"] },
      {
        command: "bundletool",
        args: ["dump", "manifest", `--bundle=${aab}`],
        options: { quiet: true },
      },
      { command: "submit-fixture", args: ["android", aab, "4.0.3", "80"] },
      {
        command: "asc",
        args: ["ipa-info", "--path", ipa, "--output", "json"],
        options: { quiet: true },
      },
    ]);
  }));

test("doctor reports generic and provider failures and exits one", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const { output, stdout } = captureOutput();
    const dependencies = {
      root,
      providers,
      output,
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
    };

    expect(await main(["doctor", "--platform", "android", "--json"], dependencies)).toBe(1);
    expect(JSON.parse(stdout[0])).toMatchObject({
      ok: false,
      result: [
        { name: "node", ok: true },
        { name: "nitro-ui", ok: true },
        { name: "config", ok: true },
        { name: "profile", ok: true },
        { name: "android signing", ok: false, fix: "Provide synthetic signing settings." },
      ],
    });
    expect(await main(["doctor", "--profile", "missing", "--json"], dependencies)).toBe(1);
    expect(JSON.parse(stdout[1]).result.at(-1)).toMatchObject({ name: "profile", ok: false });
  }));

test("providers resolve NitroUI from a parent workspace", () =>
  inTemp(async (workspace) => {
    const root = join(workspace, "app");
    const binaries = join(workspace, "node_modules", ".bin");
    await copyNativeProjects(root);
    await mkdir(join(workspace, "node_modules"));
    await rename(join(root, "node_modules", ".bin"), binaries);
    await init(root, { force: false, dryRun: false });

    const { output, stdout } = captureOutput();
    const dependencies = { root, output, secrets: fakeSecrets() };
    const dryRun = ["--dry-run", "--json"];
    await main(["doctor", "--platform", "ios", ...dryRun], dependencies);
    await main(["doctor", "--platform", "android", ...dryRun], dependencies);
    expect(await main(["build", "--platform", "android", ...dryRun], dependencies)).toBe(0);

    const [iosDoctor, androidDoctor, androidBuild] = stdout.map((line) => JSON.parse(line));
    const command = join(binaries, "nitro-ui");
    expect(iosDoctor.plan).toContainEqual(expect.objectContaining({ command, args: ["--help"] }));
    expect(
      androidDoctor.result.filter(({ name }: { name: string }) => name === "nitro-ui"),
    ).toMatchObject([{ ok: true }, { ok: true }]);
    expect(androidBuild.plan).toContainEqual(
      expect.objectContaining({ command, args: ["prepare"] }),
    );
  }));

test("credentials routes to the requested provider and honors --yes", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const fake = fakeRunner();
    const secrets = fakeSecrets();
    const { output } = captureOutput();
    const dependencies = {
      root,
      providers,
      output,
      runner: fake.runner,
      secrets,
      interactive: true,
    };

    expect(await main(["credentials", "--platform", "android", "--yes"], dependencies)).toBe(0);
    expect(await secrets.has(signingRef)).toBe(true);
    expect(await main(["credentials", "--platform", "ios"], dependencies)).toBe(0);
    expect(fake.calls).toEqual([
      { command: "credential-fixture", args: ["android", "non-interactive"] },
      { command: "credential-fixture", args: ["ios", "interactive"] },
    ]);
  }));

test("release all stops before any submission when a platform build fails", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const fake = fakeRunner();
    const { output, stderr } = captureOutput();
    const brokenProviders = {
      ...providers,
      android: {
        ...providers.android,
        async build() {
          throw new Error("Synthetic Android failure.");
        },
      },
    };
    expect(
      await main(["release", "--platform", "all"], {
        root,
        providers: brokenProviders,
        output,
        runner: fake.runner,
        secrets: fakeSecrets(),
      }),
    ).toBe(1);
    expect(fake.calls.map(({ command, args }) => [command, args[0]])).toEqual([
      ["build-number-fixture", "ios"],
      ["nitro-ui", "bundle"],
      ["build-number-fixture", "android"],
    ]);
    expect(stderr.join("")).toContain("Synthetic Android failure.");
  }));

// The example resolves its app id at build time, so these tests read a copy of its native
// projects pinned to the default id (see copyNativeProjects).
test("CLI prints dry-run build and submit plans against a copy of the example project", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    const config = await detectConfig(root);
    const { output, stdout, stderr } = captureOutput();
    const dependencies = {
      root,
      providers,
      output,
      loadConfig: async () => config,
      secrets: fakeSecrets(),
    };

    for (const platform of ["ios", "android"] as const) {
      const path = `Example.${artifactExtension[platform]}`;
      expect(await main(["build", "--platform", platform, "--dry-run", "--json"], dependencies)).toBe(
        0,
      );
      expect(
        await main(
          ["submit", "--platform", platform, "--path", path, "--dry-run", "--json"],
          dependencies,
        ),
      ).toBe(0);
    }
    expect(
      stdout.map((line) =>
        JSON.parse(line).plan.map(({ command }: { command: string }) => command.replace(/^.*\//, "")),
      ),
    ).toEqual([
      ["build-number-fixture", "nitro-ui"],
      ["asc", "submit-fixture"],
      ["build-number-fixture", "nitro-ui"],
      ["bundletool", "submit-fixture"],
    ]);
    expect(stderr.join("")).toContain("Would run");
  }));

test.each(["submit", "release"])(
  "%s --skip-wait skips iOS processing and group assignment",
  (command) =>
    inTemp(async (root) => {
      await copyNativeProjects(root);
      const config = await detectConfig(root);
      config.ios!.appStoreConnect = { testflightGroups: ["Internal"] };
      config.android!.play = { serviceAccount: { env: "SYNTHETIC_PLAY_ACCOUNT" }, track: "internal" };
      const argv =
        command === "submit"
          ? ["submit", "--platform", "ios", "--path", "Example.ipa"]
          : ["release", "--platform", "all"];

      for (const skipWait of [false, true]) {
        const { output, stdout, stderr } = captureOutput();
        expect(
          await main([...argv, "--dry-run", "--json", ...(skipWait ? ["--skip-wait"] : [])], {
            root,
            output,
            loadConfig: async () => config,
            secrets: fakeSecrets(),
          }),
        ).toBe(0);

        const { plan } = JSON.parse(stdout[0]) as { plan: PlannedCommand[] };
        const asc = plan.filter(({ command }) => command === "asc");
        const upload = asc.find(({ args }) => args[0] === "builds" && args[1] === "upload");
        expect(upload).toBeDefined();
        expect(upload?.args.includes("--wait")).toBe(!skipWait);
        expect(asc.some(({ args }) => args[0] === "builds" && args[1] === "add-groups")).toBe(
          !skipWait,
        );
        if (command === "release") expect(stderr.join("")).toContain("<edit-id>:commit");
      }
    }),
);

test("an iOS preview release plans a release-testing IPA with no TestFlight upload", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    const config = await detectConfig(root);
    const { output, stdout, stderr } = captureOutput();
    expect(
      await main(["release", "--platform", "ios", "--profile", "preview", "--dry-run", "--json"], {
        root,
        output,
        loadConfig: async () => config,
        secrets: fakeSecrets(),
    }),
  ).toBe(0);
  const { plan, result } = JSON.parse(stdout[0]);
  expect(plan.some(({ command }: PlannedCommand) => command === "asc")).toBe(false);
  expect(stderr.join("")).toContain("release-testing");
  expect(result.submissions[0].message).toContain("Skipped TestFlight");
  }));

test("reject simulator submissions and invalid flag combinations before provider calls", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const fake = fakeRunner();
    const { output, stdout } = captureOutput();
    const dependencies = { root, providers, output, runner: fake.runner, secrets: fakeSecrets() };

    expect(
      await main(
        ["release", "--platform", "all", "--profile", "development", "--json"],
        dependencies,
      ),
    ).toBe(1);
    expect(JSON.parse(stdout[0]).error).toContain("Simulator builds are local");
    expect(await main(["build", "--platform", "all", "--json"], dependencies)).toBe(1);
    expect(JSON.parse(stdout[1]).code).toBe("USAGE");
    expect(await main(["build", "--platform", "ios", "--skip-wait", "--json"], dependencies)).toBe(
      1,
    );
    expect(JSON.parse(stdout[2]).error).toBe("--skip-wait is available for submit and release.");
    expect(fake.calls).toEqual([]);
  }));

test("release passes Play options to Android only and devices reaches the iOS provider", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const submitted: [string, unknown][] = [];
    const requests: unknown[] = [];
    const recording = (platform: Platform): PlatformProvider => ({
      ...provider(platform),
      async submit(_ctx, artifact, options) {
        submitted.push([artifact.platform, options]);
        return { platform, message: "Synthetic submission." };
      },
      ...(platform === "ios"
        ? {
            async devices(_ctx, request) {
              requests.push(request);
              return [];
            },
          }
        : {}),
    });
    const { output, stdout } = captureOutput();
    const dependencies = {
      root,
      providers: { ios: recording("ios"), android: recording("android") },
      output,
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
    };
    expect(
      await main(
        ["release", "--platform", "all", "--track", "beta", "--rollout", "20", "--skip-wait"],
        dependencies,
      ),
    ).toBe(0);
    expect(submitted).toEqual([
      ["ios", { skipWait: true }],
      ["android", { skipWait: true, track: "beta", rollout: 20 }],
    ]);
    expect(await main(["devices", "add", "--via-url", "--json"], dependencies)).toBe(0);
    expect(requests).toEqual([
      { action: "add", name: undefined, udid: undefined, viaUrl: true, listen: undefined, publicUrl: undefined },
    ]);
    expect(JSON.parse(stdout.at(-1)!)).toMatchObject({ ok: true, command: "devices", result: [] });
  }));

test("credentials --repair passes repair and yes to the provider and returns its signing report", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const received: unknown[] = [];
    const ios: PlatformProvider = {
      ...provider("ios"),
      async credentials(_ctx, options) {
        received.push(options);
        return { removed: [], warnings: ["synthetic"] };
      },
    };
    const { output, stdout } = captureOutput();
    const dependencies = {
      root,
      providers: { ios, android: provider("android") },
      output,
      interactive: true,
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
    };
    expect(await main(["credentials", "--platform", "ios", "--repair", "--json"], dependencies)).toBe(0);
    expect(await main(["credentials", "--platform", "ios", "--repair", "--yes", "--json"], dependencies)).toBe(0);
    expect(received).toEqual([
      { interactive: true, repair: true, yes: false },
      { interactive: false, repair: true, yes: true },
    ]);
    for (const line of stdout) {
      expect(JSON.parse(line)).toMatchObject({
        ok: true,
        command: "credentials",
        result: { platform: "ios", configured: true, signing: { removed: [], warnings: ["synthetic"] } },
      });
    }
  }));

test("a forbidden Play track or rollout fails before anything is built", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: false, dryRun: false });
    const path = join(root, "nitro-ship.json");
    const config = JSON.parse(await readFile(path, "utf8"));
    // A store setup that targets production; the preview profile inherits it.
    config.android.play = { serviceAccount: { env: "SYNTHETIC_PLAY" }, track: "production", rollout: 10 };
    await writeFile(path, JSON.stringify(config));
    const built: string[] = [];
    const building = (platform: Platform): PlatformProvider => ({
      ...provider(platform),
      async nextBuildNumber() {
        built.push(platform);
        return "1";
      },
    });
    const fake = fakeRunner();
    const { output, stdout } = captureOutput();
    const dependencies = {
      root,
      providers: { ios: building("ios"), android: building("android") },
      output,
      runner: fake.runner,
      secrets: fakeSecrets(),
    };
    const failures: [string[], string, string][] = [
      [["release", "--platform", "all", "--profile", "preview"], "PLAY_TRACK", "distribution internal"],
      [["release", "--platform", "android", "--profile", "preview", "--track", "production"], "PLAY_TRACK", "production track"],
      [["submit", "--platform", "android", "--profile", "preview", "--path", "App.aab"], "PLAY_TRACK", "production track"],
    ];
    for (const [argv, code, message] of failures) {
      expect(await main([...argv, "--json"], dependencies)).toBe(1);
      const result = JSON.parse(stdout.at(-1)!);
      expect(result.code).toBe(code);
      expect(result.error).toContain(message);
    }
    expect(built).toEqual([]);
    expect(fake.calls).toEqual([]);
    // The preview profile may still ship to a testing track.
    expect(
      await main(["release", "--platform", "android", "--profile", "preview", "--track", "internal", "--json"], dependencies),
    ).toBe(0);
    expect(built).toEqual(["android"]);
  }));
