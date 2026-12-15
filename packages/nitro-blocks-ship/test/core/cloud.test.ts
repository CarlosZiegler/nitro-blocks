import { expect, test } from "bun:test";
import { chmodSync, unlinkSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { main } from "../../src/cli.ts";
import { init } from "../../src/core/init.ts";
import { ShipError } from "../../src/core/errors.ts";
import type { Providers } from "../../src/core/providers.ts";
import type { Platform, PlatformProvider } from "../../src/core/types.ts";
import { captureOutput, copyNativeProjects, fakeRunner, fakeSecrets, inTemp, testGit } from "./support.ts";

const token = `nct_${"a1b2c3d4e5".repeat(4)}`;
const projectId = "prj_0123456789abcdef";

function provider(platform: Platform, failBuild = false): PlatformProvider {
  return {
    platform,
    async doctor() {
      return [];
    },
    async credentials() {},
    async nextBuildNumber() {
      return "42";
    },
    async build(ctx, { buildNumber }) {
      if (failBuild) {
        throw new ShipError(
          "COMMAND",
          `xcodebuild archive failed in /Users/someone/app with password=hunter2\n** ARCHIVE FAILED **`,
        );
      }
      const artifactPath = join(ctx.workDir, platform === "ios" ? "Example.ipa" : "Example.aab");
      await writeFile(artifactPath, "synthetic release artifact");
      return { platform, artifactPath, version: ctx.config.app.version, buildNumber };
    },
    async submit(_ctx, artifact) {
      return { platform: artifact.platform, message: "Synthetic submission.", url: "https://appstoreconnect.apple.com/apps/1/testflight/ios" };
    },
  };
}

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown>;
  authorization: string | null;
}

function cloudFake(mode: "up" | "down" = "up") {
  const calls: Call[] = [];
  const fetch = async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (mode === "down") throw new TypeError("fetch failed");
    calls.push({
      method: init?.method ?? "GET",
      path: url.pathname,
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      authorization: new Headers(init?.headers).get("authorization"),
    });
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  return { calls, fetch };
}

async function setup(root: string, cloud: Record<string, unknown> | undefined) {
  await copyNativeProjects(root);
  await init(root, { force: true, dryRun: false });
  const path = join(root, "nitro-ship.json");
  const config = JSON.parse(await readFile(path, "utf8"));
  if (cloud) config.cloud = cloud;
  await writeFile(path, JSON.stringify(config, null, 2));
}

function deps(root: string, fetch: ReturnType<typeof cloudFake>["fetch"], providers: Providers, env: NodeJS.ProcessEnv = { NITRO_CLOUD_TOKEN: token }) {
  const { output, stderr } = captureOutput();
  return {
    stderr,
    dependencies: {
      root,
      providers,
      output,
      runner: fakeRunner().runner,
      secrets: fakeSecrets(),
      env,
      cloud: { fetch },
    },
  };
}

const providers: Providers = { ios: provider("ios"), android: provider("android") };

test("release reports the build attempt, its phases and the store submission", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const cloud = cloudFake();
    const { dependencies } = deps(root, cloud.fetch, providers);
    expect(await main(["release", "--platform", "ios"], dependencies)).toBe(0);

    const builds = cloud.calls.filter((call) => call.path.includes("/builds/") && !call.path.includes("submissions"));
    const buildId = String(builds[0]!.body.buildId);
    expect(builds.every((call) => call.path === `/v1/projects/${projectId}/builds/${buildId}`)).toBe(true);
    expect(builds.map((call) => call.body.status)).toEqual(["running", "running", "running", "succeeded"]);
    const final = builds.at(-1)!.body;
    expect(final).toMatchObject({
      appId: "com.example.nitroui",
      platform: "ios",
      profile: "production",
      distribution: "store",
      buildNumber: "42",
      artifact: { kind: "ipa", fileName: "Example.ipa", size: 26 },
    });
    expect((final.phases as { name: string; status: string }[]).map((entry) => `${entry.name}:${entry.status}`)).toEqual([
      "version:succeeded",
      "build:succeeded",
      "inspect:succeeded",
    ]);
    const submissions = cloud.calls.filter((call) => call.path.includes("/submissions/"));
    expect(submissions.map((call) => call.body.status)).toEqual(["uploading", "available_to_testers"]);
    expect(submissions[0]!.path).toStartWith(`/v1/builds/${buildId}/submissions/`);
    expect(submissions[1]!.body.storeUrl).toBe("https://appstoreconnect.apple.com/apps/1/testflight/ios");
    expect(cloud.calls.every((call) => call.authorization === `Bearer ${token}`)).toBe(true);
  }));

test("the Play submission report uses the resolved --track and --rollout", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const path = join(root, "nitro-ship.json");
    const config = JSON.parse(await readFile(path, "utf8"));
    config.android.play = { serviceAccount: { env: "SYNTHETIC_PLAY" }, track: "internal", releaseStatus: "completed" };
    await writeFile(path, JSON.stringify(config));
    const runs: [string[], { track: unknown; status: unknown }[]][] = [
      [[], [{ track: "internal", status: "uploading" }, { track: "internal", status: "available_to_testers" }]],
      [
        ["--track", "production", "--rollout", "10"],
        [{ track: "production", status: "uploading" }, { track: "production", status: "uploaded" }],
      ],
      // Another track does not inherit releaseStatus completed, so testers do not have it yet.
      [["--track", "beta"], [{ track: "beta", status: "uploading" }, { track: "beta", status: "uploaded" }]],
    ];
    for (const [flags, expected] of runs) {
      const cloud = cloudFake();
      const { dependencies } = deps(root, cloud.fetch, providers);
      expect(await main(["release", "--platform", "android", ...flags], dependencies)).toBe(0);
      const submissions = cloud.calls.filter((call) => call.path.includes("/submissions/"));
      expect(submissions.map(({ body }) => ({ track: body.track, status: body.status }))).toEqual(expected);
    }
  }));

test("a failed build is reported with a scrubbed error and still fails locally", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const cloud = cloudFake();
    const { dependencies } = deps(root, cloud.fetch, { ios: provider("ios", true), android: provider("android") });
    expect(await main(["build", "--platform", "ios"], dependencies)).toBe(1);
    const final = cloud.calls.at(-1)!.body;
    expect(final.status).toBe("failed");
    expect(final.artifact).toBeUndefined();
    expect(final.error).toMatchObject({ code: "COMMAND" });
    const text = JSON.stringify(final);
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("/Users/someone");
    expect(text).toContain("ARCHIVE FAILED");
    expect((final.phases as { name: string; status: string }[]).at(-1)).toMatchObject({ name: "build", status: "failed" });
  }));

test("a Cloud outage never fails the build; the outbox delivers on the next run", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const down = cloudFake("down");
    const first = deps(root, down.fetch, providers);
    expect(await main(["build", "--platform", "ios"], first.dependencies)).toBe(0);
    expect(first.stderr.join("")).toContain("Nitro Cloud is unavailable");
    const outbox = join(root, ".nitro-ship", "cloud-outbox");
    const queued = await readdir(outbox);
    expect(queued.length).toBe(4);
    for (const name of queued) expect(await readFile(join(outbox, name), "utf8")).not.toContain(token);

    const up = cloudFake();
    const second = deps(root, up.fetch, providers);
    expect(await main(["build", "--platform", "ios"], second.dependencies)).toBe(0);
    expect(await readdir(outbox)).toEqual([]);
    const ids = new Set(up.calls.map((call) => call.body.buildId));
    expect(ids.size).toBe(2);
    expect(up.calls.length).toBe(8);
  }));

test("without a cloud block or token nothing is sent", () =>
  inTemp(async (root) => {
    await setup(root, undefined);
    const cloud = cloudFake();
    expect(await main(["build", "--platform", "ios"], deps(root, cloud.fetch, providers).dependencies)).toBe(0);
    expect(cloud.calls).toEqual([]);

    await setup(root, { url: "https://cloud.example.test", projectId });
    const missing = deps(root, cloud.fetch, providers, {});
    expect(await main(["build", "--platform", "ios"], missing.dependencies)).toBe(0);
    expect(cloud.calls).toEqual([]);
    expect(missing.stderr.join("")).toContain("Nitro Cloud reporting is off");
  }));

test("the cloud block is validated", () =>
  inTemp(async (root) => {
    await setup(root, { url: "http://cloud.example.test", projectId });
    const cloud = cloudFake();
    const { dependencies, stderr } = deps(root, cloud.fetch, providers);
    expect(await main(["build", "--platform", "ios"], dependencies)).toBe(1);
    expect(stderr.join("")).toContain("$.cloud.url");
  }));


test("failure to remove a delivered outbox entry leaves subsequent builds reportable", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const outbox = join(root, ".nitro-ship", "cloud-outbox");
    const pending = join(outbox, "pending.json");
    await mkdir(outbox, { recursive: true });
    const path = `/v1/projects/${projectId}/builds/test-outbox`;
    await writeFile(pending, JSON.stringify({ method: "PUT", path, body: {} }));

    const up = cloudFake();
    const fetch = async (input: string | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname === path) {
        await rm(pending);
        await mkdir(pending); // A concurrent replacement that file removal cannot unlink.
      }
      return up.fetch(input, init);
    };
    const { dependencies, stderr } = deps(root, fetch, providers);
    expect(await main(["build", "--platform", "ios"], dependencies)).toBe(0);
    expect(stderr.join("")).toContain("Could not process an entry in the Nitro Cloud outbox");
    expect(up.calls.at(-1)?.body.status).toBe("succeeded");
  }));

test("an unreadable artifact still yields a successful build report without a digest", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    const up = cloudFake();
    const { dependencies, stderr } = deps(root, up.fetch, providers);
    const artifactPath = join(root, "Example.ipa");
    const ios: PlatformProvider = {
      ...providers.ios,
      async build(ctx, { buildNumber }) {
        await writeFile(artifactPath, "synthetic release artifact");
        return { platform: "ios", artifactPath, version: ctx.config.app.version, buildNumber };
      },
    };
    dependencies.providers = { ...providers, ios };
    const stderrWriter = dependencies.output.stderr;
    dependencies.output.stderr = (text) => {
      if (text.includes("Artifact ")) {
        if (process.getuid?.() === 0) unlinkSync(artifactPath);
        else chmodSync(artifactPath, 0o000);
      }
      stderrWriter(text);
    };
    try {
      expect(await main(["build", "--platform", "ios"], dependencies)).toBe(0);
      expect(stderr.join("")).toContain("Could not read the artifact metadata for Nitro Cloud");
      expect(up.calls.at(-1)?.body).toMatchObject({ status: "succeeded", buildNumber: "42" });
      expect(up.calls.at(-1)?.body.artifact).toBeUndefined();
    } finally {
      if (process.getuid?.() !== 0) chmodSync(artifactPath, 0o600);
    }
  }));

test("the build report carries the commit and its committer date for the lead time", () =>
  inTemp(async (root) => {
    await setup(root, { url: "https://cloud.example.test", projectId });
    testGit(root).commit("feat: Ship it", "2026-06-01T08:30:00+02:00");
    const cloud = cloudFake();
    const { dependencies } = deps(root, cloud.fetch, providers);
    expect(await main(["build", "--platform", "ios"], dependencies)).toBe(0);
    const final = cloud.calls.filter((call) => call.path.includes("/builds/")).at(-1)!.body;
    expect(final.git).toMatchObject({ committedAt: "2026-06-01T06:30:00.000Z", dirty: false });
    expect(String((final.git as { commit: string }).commit)).toMatch(/^[0-9a-f]{40}$/);
  }));
