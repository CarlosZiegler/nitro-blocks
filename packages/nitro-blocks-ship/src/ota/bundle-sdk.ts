import { spawn } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { childEnv } from "../core/child-env.ts";
import { ShipError } from "../core/errors.ts";
import type { BundleRequest } from "./bundle.ts";
import type { Platform } from "../core/types.ts";

// The SDK ships Bun TypeScript and resolves its split relative to the app directory.
const input = JSON.parse(process.argv[2]!) as BundleRequest;
const appRequire = createRequire(join(input.root, "package.json"));
const sdkRequire = createRequire(appRequire.resolve("nitro-ui-cli/package.json"));
const bundler = await loadModule("nitro-ui-bundler", "src/staticFramework.ts");
const split = bundler.splitStaticFramework as
  | ((
      entry: string,
      options: {
        mode: "production";
        platform: Platform;
        reactCompiler: boolean;
        appPlugins: { root: string; entries: BundleRequest["plugins"] };
        assetCatalog?: string;
        androidAssetsDirectory?: string;
      },
      sourceMaps: boolean,
    ) => Promise<{
      app: string;
      frameworkId?: string;
      appSourceMap?: unknown;
      appMaps?: { line: number; map: { toString(): string } }[];
    }>)
  | undefined;
if (!split) {
  throw new ShipError(
    "OTA",
    "nitro-ui-bundler has no splitStaticFramework. Install the version that ships the static-framework split.",
  );
}
const entry = join(input.root, input.entry);
const assetDirectory = join(input.workDir, `assets-${input.platform}`);
const assets =
  input.platform === "ios"
    ? { assetCatalog: assetDirectory }
    : { androidAssetsDirectory: assetDirectory };
const { app, frameworkId: splitId, appSourceMap: legacyMap, appMaps } = await split(entry, {
  mode: "production",
  platform: input.platform,
  reactCompiler: input.reactCompiler,
  appPlugins: { root: input.root, entries: input.plugins },
  ...assets,
}, true);
// NitroUI 0.6 supplies the zero-based start of each chunk in the assembled script.
const appSourceMap = appMaps?.length
  ? {
      version: 3,
      sections: appMaps.map(({ line, map }) => ({ offset: { line, column: 0 }, map: JSON.parse(map.toString()) })),
    }
  : legacyMap;
const frameworkId = splitId ?? app.match(/framework\?\.id !== "([0-9a-f]{64})"/)?.[1];
if (!frameworkId) {
  throw new ShipError("OTA", "The split app bundle has no Static Hermes framework id.");
}
const directory = join(input.workDir, `ota-${input.platform}`);
await mkdir(directory, { recursive: true });
await writeFile(join(directory, "main.js"), app);
// Older bundlers return no map; the update is then published without one.
if (appSourceMap) await writeFile(join(directory, "main.js.map"), JSON.stringify(appSourceMap));
const hermes = await loadModule("nitro-hermes", "src/index.ts");
const hermescPath = hermes.hermescPath;
if (typeof hermescPath !== "string") {
  throw new ShipError("OTA", "nitro-hermes did not export hermescPath. Reinstall nitro-hermes.");
}
await compile(hermescPath, directory, appSourceMap !== undefined);
const names = new Set(referencedAssets(app));
for (const path of await readdir(assetDirectory, { recursive: true })) {
  if (input.platform === "ios") {
    const name = /^([^/]+)\.(?:imageset|dataset)\/Contents\.json$/.exec(path)?.[1];
    if (name) names.add(name);
  } else if (/^(?:font|svg|drawable-[^/]+)\//.test(path)) {
    const file = basename(path);
    if (/\.[^.]+$/.test(file)) names.add(file.replace(/\.[^.]+$/, ""));
  }
}
await writeFile(
  join(directory, "metadata.json"),
  JSON.stringify({ frameworkId, referencedAssets: [...names].sort() }),
);

function referencedAssets(app: string): string[] {
  const names = new Set<string>();
  for (const match of app.matchAll(/resourceName:\s*["']([^"']+)["']/g)) names.add(match[1]!);
  return [...names].sort();
}

async function loadModule(name: string, source: string): Promise<Record<string, unknown>> {
  let packageJson: string;
  try {
    packageJson = sdkRequire.resolve(`${name}/package.json`);
  } catch (error) {
    throw new ShipError(
      "OTA",
      `Install ${name} in the app before publishing an update. nitro-ship update rebuilds only the app bytecode.`,
      { cause: error },
    );
  }
  try {
    return (await import(pathToFileURL(join(dirname(packageJson), source)).href)) as Record<
      string,
      unknown
    >;
  } catch (error) {
    throw new ShipError(
      "OTA",
      `Cannot load ${name}. ${error instanceof Error ? error.message : ""}`.trim(),
      {
        cause: error,
      },
    );
  }
}

async function compile(hermesc: string, directory: string, sourceMap: boolean): Promise<void> {
  // The map flag does not change the bytecode; it only writes main.hbc.map next to it.
  const args = [
    "-O",
    "-g0",
    "-Xes6-block-scoping",
    "-Xasync-generators",
    "-emit-binary",
    ...(sourceMap ? ["-output-source-map"] : []),
    "-out",
    "main.hbc",
    "main.js",
  ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(hermesc, args, { cwd: directory, env: childEnv() });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      reject(
        new ShipError("OTA", `Cannot run hermesc at ${hermesc}. Reinstall nitro-hermes.`, {
          cause: error,
        }),
      );
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new ShipError("OTA", `hermesc exited with status ${code}. ${stderr}`.trim()));
    });
  });
}
