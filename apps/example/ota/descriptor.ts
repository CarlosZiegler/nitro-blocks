import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, open, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type Platform = "ios" | "android";
interface PreparedBuild {
  cliDirectory: string;
  nitroVersion: string;
  packages: Record<string, string>;
  modules: { directory: string; name: string }[];
}
interface AppConfig {
  entry?: string;
  reactCompiler?: boolean;
}

export const appRoot = fileURLToPath(new URL("../", import.meta.url));
const workspaceRoot = join(appRoot, "../..");
const excludedDirectories = new Set(["build", "node_modules", "nitrogen", "test", "tests"]);
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

async function json(path: string) {
  return JSON.parse(await readFile(path, "utf8"));
}

export async function buildInputs() {
  const prepared: PreparedBuild = await json(join(appRoot, ".nitro/android/packages.json"));
  const app: AppConfig = await json(join(appRoot, "app.json"));
  return { prepared, app };
}

function canonicalDescriptor(descriptor: Record<string, unknown>) {
  return JSON.stringify(
    Object.fromEntries(Object.entries(descriptor).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
  );
}

async function files(directory: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(directory, prefix), { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") || excludedDirectories.has(entry.name)) continue;
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...(await files(directory, path + "/")));
    if (entry.isFile()) result.push(path);
  }
  return result.sort();
}

async function nativeModuleDigests(prepared: PreparedBuild, platform: Platform) {
  const groups = new Map<string, Record<string, string>>([
    ["sdk/nitro", { version: sha256(prepared.nitroVersion) }],
  ]);
  async function add(directory: string, name: string, paths: string[]) {
    const inputs: Record<string, string> = {};
    for (const path of paths) inputs[path] = sha256(await readFile(join(directory, path)));
    groups.set(name, inputs);
    return inputs;
  }

  for (const [name, directory] of Object.entries(prepared.packages)) {
    await add(directory, `sdk/${name}`, ["package.json"]);
  }
  for (const { directory, name } of prepared.modules) {
    const paths = (await files(directory)).filter(
      (path) =>
        path === "nitro.json" ||
        path === "package.json" ||
        path === "Package.swift" ||
        path.endsWith(".nitro.ts") ||
        path.startsWith("cpp/") ||
        path.startsWith(platform + "/"),
    );
    await add(directory, `modules/${name}`, paths);
  }

  const nativeRoot = join(appRoot, platform);
  const appPaths = (await files(nativeRoot)).filter((path) =>
    platform === "ios"
      ? /\.(?:swift|m|mm|c|cc|cpp|h|hpp|entitlements|xcprivacy)$/.test(path) ||
        path.endsWith("Info.plist") ||
        path.endsWith("Package.resolved")
      : path.startsWith("app/src/main/") ||
        path === "settings.gradle.kts" ||
        path === "gradle.properties",
  );
  const appInputs = await add(nativeRoot, `app/${platform}`, appPaths);
  if (platform === "ios") {
    const projectPath = "NitroUI.xcodeproj/project.pbxproj";
    const project = await readFile(join(nativeRoot, projectPath), "utf8");
    appInputs[projectPath] = sha256(
      project.replace(/^\s*(?:CURRENT_PROJECT_VERSION|MARKETING_VERSION)\s*=.*$/gm, ""),
    );
  } else {
    for (const path of ["build.gradle.kts", "app/build.gradle.kts"]) {
      const code = await readFile(join(nativeRoot, path), "utf8");
      appInputs[path] = sha256(code.replace(/^\s*version(?:Code|Name)\s*=.*$/gm, ""));
    }
  }
  const patchDirectory = join(workspaceRoot, "patches");
  await add(
    patchDirectory,
    "patches",
    (await files(patchDirectory)).filter((path) => path.endsWith(".patch")),
  );
  return [...groups.keys()].sort().map((name) => ({
    name,
    sha256: sha256(canonicalDescriptor(groups.get(name)!)),
  }));
}

export async function readHbcVersion(path: string) {
  const file = await open(path);
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await file.read(header);
    if (bytesRead !== header.length || header.readBigUInt64LE() !== 0x1f1903c103bc1fc6n) {
      throw new Error(`Invalid Hermes bytecode header in ${path}`);
    }
    return header.readUInt32LE(8);
  } finally {
    await file.close();
  }
}

export async function assetInventory(platform: Platform, directory: string) {
  const names = (await files(directory)).flatMap((path) => {
    if (platform === "ios") {
      const match = /^([^/]+)\.(?:imageset|dataset)\/Contents\.json$/.exec(path);
      return match ? [match[1]] : [];
    }
    if (!/^(?:font|svg|drawable-[^/]+)\//.test(path)) return [];
    return [basename(path).replace(/\.[^.]+$/, "")];
  });
  return [...new Set(names)].sort();
}

async function writeDescriptor(
  platform: Platform,
  bundle: string,
  framework: string,
  assets: string,
  output: string,
  appId: string,
) {
  const { prepared, app } = await buildInputs();
  const file = await open(framework);
  let frameworkId: string | undefined;
  try {
    const size = (await file.stat()).size;
    const tail = Buffer.alloc(Math.min(size, 512));
    await file.read(tail, 0, tail.length, size - tail.length);
    frameworkId = /\/\/ NitroUI frameworkId: ([a-f0-9]{64})\n$/.exec(tail.toString())?.[1];
  } finally {
    await file.close();
  }
  if (!frameworkId)
    throw new Error("Missing Static Hermes framework ID. Install the pinned bundler patch.");
  const sdk = await json(join(prepared.cliDirectory, "package.json"));
  const hermes = await json(join(prepared.packages["nitro-hermes"], "package.json"));
  const compiler = hermes.optionalDependencies["nitro-hermes-darwin-arm64"];
  const hermesRevision = /^0\.0\.0-g([a-f0-9]{40})\./.exec(compiler)?.[1];
  if (!hermesRevision) throw new Error("Missing pinned Hermes revision");
  const layout = await json(join(appRoot, ".nitro/native/layout-provider/package.json"));
  const descriptor = {
    schema: 1,
    appId,
    platform,
    frameworkId,
    hbcVersion: await readHbcVersion(bundle),
    hermesRevision,
    sdkVersion: sdk.version,
    layoutProvider: `${layout.name}@${layout.version}`,
    nativeModules: await nativeModuleDigests(prepared, platform),
  };
  // ota/config.local.json (git-ignored) points Release builds at your own update server and keys.
  const localConfig = join(appRoot, "ota/config.local.json");
  const config = await json(existsSync(localConfig) ? localConfig : join(appRoot, "ota/config.json"));
  const simulator = platform === "ios" && process.env.PLATFORM_NAME === "iphonesimulator";
  const testPort = simulator
    ? process.env.NITRO_OTA_TEST_PORT || undefined
    : platform === "android"
      ? process.env.NITRO_OTA_ANDROID_TEST_PORT || undefined
      : undefined;
  const testOnlyLoopback = testPort !== undefined;
  if (testOnlyLoopback) {
    if (!/^[0-9]+$/.test(testPort) || Number(testPort) < 1 || Number(testPort) > 65535) {
      throw new Error("The OTA proof server port must be between 1 and 65535");
    }
    const testKey = await json(
      join(workspaceRoot, "packages/nitro-blocks-ota/spec/test-vectors/test-key.json"),
    );
    config.publicKeys = { [testKey.keyId]: testKey.publicKeyBase64url };
    config.baseURL = `http://${simulator ? "127.0.0.1" : "10.0.2.2"}:${Number(testPort)}`;
  }
  const runtimeFingerprint = sha256(canonicalDescriptor(descriptor));
  const nativeAssets = await assetInventory(platform, assets);
  const bytes = await readFile(bundle);
  const publishedDescriptor = {
    ...descriptor,
    entry: app.entry ?? "src/index.tsx",
    embedded: { sha256: sha256(bytes), size: bytes.length },
    nativeAssets,
    runtimeFingerprint,
  };
  if (!simulator && !testOnlyLoopback) {
    const sidecar = join(appRoot, "build", "nitro-ota", platform + ".json");
    await mkdir(dirname(sidecar), { recursive: true });
    const staging = sidecar + "." + process.pid + ".tmp";
    await writeFile(staging, JSON.stringify(publishedDescriptor, null, 2) + "\n");
    await rename(staging, sidecar);
  }
  const resource = {
    descriptor,
    runtimeFingerprint,
    entry: publishedDescriptor.entry,
    embedded: publishedDescriptor.embedded,
    appId,
    channel: config.channel,
    publicKeys: config.publicKeys,
    baseURL: config.baseURL,
    testOnlyLoopback: testOnlyLoopback || undefined,
    nativeAssets,
  };
  await writeFile(output, JSON.stringify(resource, null, 2) + "\n");
}

if (import.meta.main) {
  const [platform, bundle, framework, assets, output, appId] = process.argv.slice(2);
  if (
    (platform !== "ios" && platform !== "android") ||
    !bundle ||
    !framework ||
    !assets ||
    !output ||
    !appId
  ) {
    throw new Error(
      "Usage: descriptor.ts <ios|android> <HBC> <framework.c> <assets> <output> <app-id>",
    );
  }
  await writeDescriptor(platform, bundle, framework, assets, output, appId);
}
