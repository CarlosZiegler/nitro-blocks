import { execFile } from "node:child_process";
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { hbcSha256, readHbcVersion } from "nitro-ota-publish";
import { childEnv } from "../core/child-env.ts";
import { ShipError, hasErrorCode } from "../core/errors.ts";
import type { Platform } from "../core/types.ts";

const execFileAsync = promisify(execFile);

export interface BytecodeBundle {
  bytes: Uint8Array;
  frameworkId: string;
  hbcVersion: number;
  referencedAssets: string[];
}

export interface BundleRequest {
  root: string;
  entry: string;
  platform: Platform;
  workDir: string;
  reactCompiler: boolean;
}

export interface BytecodeBundler {
  bundle(input: BundleRequest): Promise<BytecodeBundle>;
}

/**
 * Rebuild only the application bytecode with the store build's static-framework
 * split. `splitStaticFramework` is not a public export, so it is loaded from
 * the app's installed `nitro-ui-bundler`. This does not call
 * `bundleStaticFramework`, which would also emit native framework C.
 *
 * hermesc is spawned directly. The dry-run command runner must not swallow it,
 * because a dry run still has to compare frameworkId and hbcVersion.
 */
export function defaultBundler(): BytecodeBundler {
  return { bundle: bundleAppBytecode };
}

export async function readBundleSettings(
  root: string,
  entryOverride?: string,
): Promise<{ entry: string; reactCompiler: boolean }> {
  let entry = entryOverride ?? "src/index.tsx";
  let reactCompiler = true;
  try {
    const parsed: unknown = JSON.parse(await readFile(join(root, "app.json"), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ShipError("OTA", "app.json must be a JSON object.");
    }
    const config = parsed as { entry?: unknown; reactCompiler?: unknown };
    if (!entryOverride && typeof config.entry === "string" && config.entry.trim()) entry = config.entry;
    if (config.reactCompiler === false) reactCompiler = false;
  } catch (error) {
    if (error instanceof ShipError) throw error;
    if (!hasErrorCode(error, "ENOENT")) {
      throw new ShipError("OTA", "Cannot read app.json. Check that it is valid JSON.", { cause: error });
    }
  }
  return { entry, reactCompiler };
}

async function bundleAppBytecode(input: BundleRequest): Promise<BytecodeBundle> {
  const script = fileURLToPath(new URL("./bundle-sdk.ts", import.meta.url));
  try {
    await execFileAsync("bun", [script, JSON.stringify(input)], { cwd: input.root, env: childEnv() });
  } catch (error) {
    throw new ShipError(
      "OTA",
      `Cannot build app bytecode with NitroUI. ${error instanceof Error ? error.message : ""}`.trim(),
      { cause: error },
    );
  }
  const directory = join(input.workDir, `ota-${input.platform}`);
  const metadata = JSON.parse(await readFile(join(directory, "metadata.json"), "utf8")) as Pick<
    BytecodeBundle,
    "frameworkId" | "referencedAssets"
  >;
  const bytes = new Uint8Array(await readFile(join(directory, "main.hbc")));
  await keepSourceMaps(directory, hbcSha256(bytes).sha256);
  return { ...metadata, bytes, hbcVersion: readHbcVersion(bytes) };
}

/** Names the maps by the bytecode digest, the layout `composeBytecodeSourceMap` reads after publishing. */
async function keepSourceMaps(directory: string, sha256: string): Promise<void> {
  try {
    await rename(join(directory, "main.hbc.map"), join(directory, `${sha256}.hbc.map`));
    await rename(join(directory, "main.js.map"), join(directory, `${sha256}.js.map`));
  } catch (error) {
    if (!hasErrorCode(error, "ENOENT")) throw error;
  }
}
