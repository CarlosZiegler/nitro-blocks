/**
 * Proof helper: uploads the source map of one Release bytecode file to the Nitro Cloud configured in
 * nitro-ship.json, as `nitro-ship build` does after a store build.
 *
 * Usage: bun observe/upload-sourcemap.ts <app root> <maps dir> <main.hbc> <ios|android> [build id]
 */
import { readFile } from "node:fs/promises";
import { hbcSha256 } from "../../../packages/nitro-ota-publish/src/hbc.ts";
import { createCloudReporter } from "../../../packages/nitro-blocks-ship/src/cloud/reporter.ts";
import { composeBytecodeSourceMap } from "../../../packages/nitro-blocks-ship/src/cloud/sourcemaps.ts";
import { loadConfig, resolveProfile } from "../../../packages/nitro-blocks-ship/src/core/config.ts";
import type { Context } from "../../../packages/nitro-blocks-ship/src/core/types.ts";

const [root, maps, bytecode, platform, buildId] = process.argv.slice(2);
if (!root || !maps || !bytecode || (platform !== "ios" && platform !== "android")) {
  throw new Error("Usage: upload-sourcemap.ts <root> <maps dir> <main.hbc> <ios|android> [build id]");
}
const quiet = () => {};
const config = await loadConfig(root);
const ctx = {
  root,
  config,
  profileName: "development",
  ...resolveProfile(config, "development"),
  dryRun: false,
  log: { step: quiet, info: quiet, success: quiet, warn: (message: string) => console.error(message), error: quiet },
  workDir: root,
} as unknown as Context;
const reporter = await createCloudReporter(ctx, { env: process.env });
if (!reporter.enabled) throw new Error("Cloud reporting is not enabled.");
const { sha256 } = hbcSha256(new Uint8Array(await readFile(bytecode)));
const map = await composeBytecodeSourceMap(maps, sha256, root);
if (!map) throw new Error(`The bundler kept no source map for ${sha256}.`);
const appId = platform === "ios" ? ctx.ios!.bundleIdentifier : ctx.android!.applicationId;
await reporter.uploadSourceMap({ appId, platform, bundleSha256: sha256, ...(buildId ? { buildId } : {}) }, map);
console.log(JSON.stringify({ bundleSha256: sha256, sources: map.sources.length }));
