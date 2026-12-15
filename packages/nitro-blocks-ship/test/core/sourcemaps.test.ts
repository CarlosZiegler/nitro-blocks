import { expect, test } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createLookup,
  encodeMappings,
  flattenIndexMap,
  maxSourceMapLines,
  maxSourceMapSegments,
  type IndexSourceMap,
  type Segment,
} from "nitro-blocks-cloud-contract";
import { main } from "../../src/cli.ts";
import { composeBytecodeSourceMap, sourceMapDirectoryEnv } from "../../src/cloud/sourcemaps.ts";
import { createCloudReporter, type CloudReporter } from "../../src/cloud/reporter.ts";
import { reportUpdates } from "../../src/core/commands.ts";
import type { UpdateReport } from "../../src/ota/update.ts";
import { init } from "../../src/core/init.ts";
import type { Providers } from "../../src/core/providers.ts";
import type { Context, Platform, PlatformProvider } from "../../src/core/types.ts";
import { captureOutput, copyNativeProjects, fakeRunner, fakeSecrets, inTemp, log } from "./support.ts";

const token = `nct_${"a1b2c3d4e5".repeat(4)}`;
const projectId = "prj_0123456789abcdef";
const sha = "b".repeat(64);
// hermesc -O -g0 -output-source-map: bytecode offsets of a seven-line main.js.
const hermesMap = {
  version: 3,
  sources: ["main.js"],
  mappings:
    "AAAA,AAAA,KAAA,SAAA,KAAA,MAAA,KAAA,MAAA,EAMM,KAAK,IAAG,EAAE,EAAY,MAAO,KAAF,KAAU,EAN3C,EACY,UADZ,GACkB,IAAD,SAAA,IAAA,IAAf,EAEF,EACS,UAAK,KAAZ;",
};

test("the bundler's maps compose into bytecode offsets → project-relative sources", () =>
  inTemp(async (root) => {
    const directory = join(root, "maps");
    await mkdir(directory);
    await writeFile(join(directory, `${sha}.hbc.map`), JSON.stringify(hermesMap));
    // An index map, as the patched bundler writes it: one chunk whose code starts on line 2 of main.js.
    await writeFile(
      join(directory, `${sha}.js.map`),
      JSON.stringify({
        version: 3,
        sections: [
          {
            offset: { line: 1, column: 0 },
            map: { version: 3, sources: [join(root, "src/crash.ts")], names: [], mappings: "AAAA;AACA;AACA;AACA;AACA;AACA" },
          },
        ],
      }),
    );
    const map = await composeBytecodeSourceMap(directory, sha, root);
    expect(map!.sources).toEqual(["src/crash.ts"]);
    expect(createLookup(map!).find(1, 69)?.file).toBe("src/crash.ts");
    expect(await composeBytecodeSourceMap(directory, "c".repeat(64), root)).toBeUndefined();
  }));

/** The patched nitro-ui-bundler the example app builds with, loaded like `bundle-sdk.ts` loads it. */
async function exampleBundler() {
  const app = createRequire(join(import.meta.dir, "../../../../apps/example/package.json"));
  const sdk = createRequire(app.resolve("nitro-ui-cli/package.json"));
  const root = dirname(sdk.resolve("nitro-ui-bundler/package.json"));
  return (await import(pathToFileURL(join(root, "src/staticFramework.ts")).href)) as {
    chunkFactories: (
      chunks: { fileName: string; code: string; map: { toString(): string } | null }[],
      prefix: string,
    ) => { code: string; maps: { line: number; map: { toString(): string } }[] };
    appIndexMap: (maps: { line: number; map: { toString(): string } }[]) => IndexSourceMap;
  };
}

test("the bundler's index map places every app chunk at the line its code starts", async () => {
  const { chunkFactories, appIndexMap } = await exampleBundler();
  // Chunks of different lengths, with and without a trailing newline, and one without a map.
  const chunks = [
    { name: "app", lines: ["const a = 1", "module.exports = a"], trailing: true },
    { name: "settings", lines: ["export const s = 2"], trailing: false },
    { name: "nomap", lines: ["void 0", "void 1", "void 2"], trailing: true, noMap: true },
    { name: "checkout", lines: ["function pay() {", "  return 3", "}", "pay()"], trailing: false },
  ].map((chunk) => {
    const code = chunk.lines.join("\n") + (chunk.trailing ? "\n" : "");
    // Each line maps to line `index` of its own source, so a lookup names the chunk and the line.
    const segments: Segment[][] = chunk.lines.map((_, index) => [[0, 0, index, 0]]);
    const map = { version: 3, sources: [`src/${chunk.name}.ts`], names: [], mappings: encodeMappings(segments) };
    return { fileName: `${chunk.name}.js`, code, map: chunk.noMap ? null : { toString: () => JSON.stringify(map) }, lines: chunk.lines };
  });
  const prefix = "var NitroExample = (function () {\n  const framework = globalThis.__nitroUIFramework\n  return framework.start({";
  const { code, maps } = chunkFactories(chunks, prefix);
  const generated = code.split("\n");
  const index = appIndexMap(maps);
  expect(index.sections).toHaveLength(3);
  const lookup = createLookup(flattenIndexMap(index));
  for (const chunk of chunks.filter((candidate) => candidate.map)) {
    chunk.lines.forEach((text, line) => {
      const at = generated.indexOf(text);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(lookup.find(at + 1, 0)).toEqual({ file: `src/${chunk.fileName.replace(".js", ".ts")}`, line: line + 1, column: 0 });
    });
  }
});

test("a build reported to the Cloud asks the bundler to keep its maps; without the Cloud it does not", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    await init(root, { force: true, dryRun: false });
    const seen: (string | undefined)[] = [];
    const provider = (platform: Platform): PlatformProvider => ({
      platform,
      async doctor() {
        return [];
      },
      async credentials() {},
      async nextBuildNumber() {
        return "42";
      },
      async build(ctx, { buildNumber }) {
        seen.push(ctx.profile.env?.[sourceMapDirectoryEnv]);
        const artifactPath = join(ctx.workDir, "Example.ipa");
        await writeFile(artifactPath, "synthetic release artifact");
        return { platform, artifactPath, version: ctx.config.app.version, buildNumber };
      },
      async submit(_ctx, artifact) {
        return { platform: artifact.platform, message: "Synthetic submission." };
      },
    });
    const providers: Providers = { ios: provider("ios"), android: provider("android") };
    const run = async (env: NodeJS.ProcessEnv) => {
      const { output } = captureOutput();
      const fetch = async () => new Response("{}", { status: 200 });
      return main(["build", "--platform", "ios"], {
        root,
        providers,
        output,
        runner: fakeRunner().runner,
        secrets: fakeSecrets(),
        env,
        cloud: { fetch },
      });
    };
    const path = join(root, "nitro-ship.json");
    const config = JSON.parse(await readFile(path, "utf8"));
    config.cloud = { url: "https://cloud.example.test", projectId };
    await writeFile(path, JSON.stringify(config, null, 2));
    expect(await run({ NITRO_CLOUD_TOKEN: token })).toBe(0);
    expect(await run({ NITRO_CLOUD_DISABLED: "1" })).toBe(0);
    expect(seen[0]).toMatch(/sourcemaps\/ios$/);
    expect(seen[1]).toBeUndefined();
  }));

test("source maps are uploaded per bundle digest and invalid ones are skipped", () =>
  inTemp(async (root) => {
    const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = async (input: string | URL, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
      return new Response("{}", { status: 201 });
    };
    const ctx = {
      root,
      dryRun: false,
      log,
      config: { cloud: { url: "https://cloud.example.test", projectId } },
      secrets: fakeSecrets(),
    } as unknown as Context;
    const reporter = await createCloudReporter(ctx, { env: { NITRO_CLOUD_TOKEN: token }, fetchImpl });
    const updateId = "01937c4e-8f2a-7b3c-9d4e-5f6a7b8c9d0e";
    await reporter.uploadSourceMap(
      { appId: "com.example.nitroui", platform: "ios", bundleSha256: sha, updateId },
      { version: 3, sources: ["src/a.ts"], names: [], mappings: "AAAA" },
    );
    await reporter.uploadSourceMap(
      { appId: "com.example.nitroui", platform: "ios", bundleSha256: "not-a-digest" },
      { version: 3, sources: [], names: [], mappings: "" },
    );
    expect(calls.length).toBe(1);
    expect(calls[0]).toMatchObject({
      method: "PUT",
      path: `/v1/projects/${projectId}/sourcemaps/${sha}`,
      body: { schema: 1, kind: "hermes-bytecode", bundleSha256: sha, updateId, map: { sources: ["src/a.ts"] } },
    });
  }));

/** A reporter that records the calls a command makes. */
function recordingReporter(failUpdateOn?: Platform) {
  const calls: string[] = [];
  const reporter: CloudReporter = {
    enabled: true,
    async build() {},
    async submission() {},
    async update(report) {
      if (report.platform === failUpdateOn) throw new Error("update failed");
      calls.push(`update:${report.platform}`);
    },
    async uploadArtifact() {},
    async uploadSourceMap(upload, map) {
      calls.push(`map:${upload.platform}:${map.sources.join(",")}`);
    },
  };
  return { calls, reporter };
}

test("an oversized source map is skipped before sending, with a warning", () =>
  inTemp(async (root) => {
    const sent: string[] = [];
    const warnings: string[] = [];
    const fetchImpl = async (input: string | URL) => {
      sent.push(new URL(String(input)).pathname);
      return new Response("{}", { status: 201 });
    };
    const ctx = {
      root,
      dryRun: false,
      log: { ...log, warn: (message: string) => warnings.push(message) },
      config: { cloud: { url: "https://cloud.example.test", projectId } },
      secrets: fakeSecrets(),
    } as unknown as Context;
    const reporter = await createCloudReporter(ctx, { env: { NITRO_CLOUD_TOKEN: token }, fetchImpl });
    const upload = { appId: "com.example.nitroui", platform: "ios" as const, bundleSha256: sha };
    await reporter.uploadSourceMap(upload, {
      version: 3,
      sources: ["src/a.ts"],
      names: [],
      mappings: "A,".repeat(maxSourceMapSegments + 1).slice(0, -1),
    });
    await reporter.uploadSourceMap(upload, { version: 3, sources: ["src/a.ts"], names: [], mappings: ";".repeat(maxSourceMapLines) });
    expect(sent).toEqual([]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/Skipped the source map/);
    await reporter.uploadSourceMap(upload, { version: 3, sources: ["src/a.ts"], names: [], mappings: "AAAA" });
    expect(sent).toEqual([`/v1/projects/${projectId}/sourcemaps/${sha}`]);
  }));

test("a source map that fails for one platform never stops the other platform's report", () =>
  inTemp(async (root) => {
    const shas = { ios: "1".repeat(64), android: "2".repeat(64) };
    // iOS: the bundler kept a map that cannot be read. Android: valid maps.
    await mkdir(join(root, "work/ota-ios"), { recursive: true });
    await writeFile(join(root, "work/ota-ios", `${shas.ios}.hbc.map`), "{ not json");
    await writeFile(join(root, "work/ota-ios", `${shas.ios}.js.map`), "{}");
    await mkdir(join(root, "work/ota-android"), { recursive: true });
    await writeFile(join(root, "work/ota-android", `${shas.android}.hbc.map`), JSON.stringify(hermesMap));
    await writeFile(
      join(root, "work/ota-android", `${shas.android}.js.map`),
      JSON.stringify({ version: 3, sources: [join(root, "src/crash.ts")], names: [], mappings: "AAAA;AACA;AACA;AACA;AACA;AACA;AACA" }),
    );
    const warnings: string[] = [];
    const ctx = {
      root,
      workDir: join(root, "work"),
      dryRun: false,
      log: { ...log, warn: (message: string) => warnings.push(message) },
      config: {},
    } as unknown as Context;
    const report = (platform: Platform, index: number) =>
      ({
        platform,
        appId: "com.example.nitroui",
        channel: "production",
        rollout: 100,
        uploaded: true,
        updateId: `01937c4e-8f2a-7b3c-9d4e-5f6a7b8c9d0${index}`,
        sequence: index + 1,
        target: { runtimeFingerprint: "f".repeat(64) },
        bundle: { sha256: shas[platform], size: 10 },
      }) as unknown as UpdateReport;
    const both = [report("ios", 0), report("android", 1)];

    const composeFails = recordingReporter();
    await reportUpdates(ctx, composeFails.reporter, both, undefined);
    expect(composeFails.calls).toEqual(["update:ios", "update:android", "map:android:src/crash.ts"]);
    expect(warnings).toEqual([expect.stringMatching(/ios source map/)]);

    // An iOS update report that fails to send never stops the Android report either.
    const updateFails = recordingReporter("ios");
    await reportUpdates(ctx, updateFails.reporter, both, undefined);
    expect(updateFails.calls).toEqual(["update:android", "map:android:src/crash.ts"]);
  }));
