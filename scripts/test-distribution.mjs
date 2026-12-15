import distribution from "../packages/registry/distribution.json" with { type: "json" };
import { parse } from "yaml";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const kit = path.join(root, "packages/nitroui-kit");
const registry = path.join(root, "apps/site/public/r");
const scratch = await mkdtemp(path.join(root, ".distribution-test-"));
const app = path.join(scratch, "app");
const example = path.join(root, "apps/example");
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const saveJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");
const pkg = await readJson(path.join(kit, "package.json"));
const catalog = await readJson(path.join(registry, "registry.json"));
const publicRegistryBase = new URL("/r/", catalog.homepage).href;
let base = "";
const server = http.createServer(async (req, res) => {
  if (!/^\/r\/[a-z0-9-]+\.json$/.test(req.url)) return res.writeHead(404).end();
  try {
    const body = (await readFile(path.join(registry, path.basename(req.url)), "utf8")).replaceAll(
      publicRegistryBase,
      base + "/",
    );
    res.writeHead(200, { "Content-Type": "application/json" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

async function run(command, args, cwd = app) {
  const options = {
    cwd,
    env: { ...process.env, CI: "1", npm_config_offline: "true" },
    maxBuffer: 8_000_000,
  };
  if (process.platform === "darwin") {
    args = [
      "-p",
      '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))',
      command,
      ...args,
    ];
    command = "/usr/bin/sandbox-exec";
  }
  try {
    const { stdout, stderr } = await exec(command, args, options);
    return stdout + stderr;
  } catch (error) {
    throw new Error(error.stdout + error.stderr, { cause: error });
  }
}

async function prepareAndCheck() {
  console.log((await run("bun", ["run", "nitro-ui", "prepare"])).trim().split("\n").at(-1));
  assert.match(await readFile(path.join(app, ".nitro/app/Package.swift"), "utf8"), /KitControls/);
  const android = await readJson(path.join(app, ".nitro/android/packages.json"));
  assert(android.modules.some((module) => module.androidLibrary === "KitControls"));
  await run("pnpm", ["run", "typecheck"]);
}

// Exercise the app's original demo imports against the copies installed by the real CLI.
async function rewriteDemoImports(useCopies) {
  const families = new Set(catalog.items.map((item) => item.name));
  const src = path.join(app, "src");
  for (const file of await readdir(src, { recursive: true })) {
    if (file.startsWith("ui/") || !/\.tsx?$/.test(file)) continue;
    const filename = path.join(src, file);
    const before = await readFile(filename, "utf8");
    const after = before.replace(/"([@a-z0-9/-]+)\/([\w-]+)"/g, (original, name, family) => {
      if (name !== (useCopies ? pkg.name : path.basename(kit))) return original;
      if (!useCopies || !families.has(family)) return JSON.stringify(pkg.name + "/" + family);
      const relative = path.relative(path.dirname(filename), path.join(src, "ui", family));
      return JSON.stringify(relative.startsWith(".") ? relative : "./" + relative);
    });
    if (before !== after) await writeFile(filename, after);
  }
}

try {
  await run("node", ["packages/registry/build.mjs", "--check"], root);
  // npm prints the archive name last; pack scripts may print before it.
  const pack = async (cwd) =>
    (await exec("npm", ["pack", "--pack-destination", scratch], { cwd })).stdout.trim().split("\n").at(-1);
  const archive = await pack(kit);
  const packed = JSON.parse(
    (await exec("tar", ["-xOzf", path.join(scratch, archive), "package/package.json"])).stdout,
  );
  assert.deepEqual(packed, pkg);
  assert(!JSON.stringify(packed).includes("workspace:"));
  await mkdir(app);
  for (const entry of ["src", "app.json", "tsconfig.json", "ios", "android", "Modules"]) {
    await cp(path.join(example, entry), path.join(app, entry), {
      recursive: true,
      filter: (file) =>
        !["node_modules", ".nitro", "nitrogen", ".build", ".gradle", ".cxx", "build"].includes(
          path.basename(file),
        ),
    });
  }
  const consumer = await readJson(path.join(example, "package.json"));
  const consumerFile = path.join(app, "package.json");
  delete consumer.devDependencies["nitro-ship"];
  delete consumer.dependencies[path.basename(kit)];
  consumer.dependencies[pkg.name] = "file:../" + archive;
  const archives = new Map();
  // The example's other workspace packages (nitro-ota, nitro-foldable, ...) install from their own
  // npm tarballs, as an app outside this repository would get them. Modules/* stay workspace links.
  for (const [name, spec] of Object.entries(consumer.dependencies)) {
    if (!spec.startsWith("workspace:")) continue;
    const source = path.join(root, "packages", name);
    if (!(await readJson(path.join(source, "package.json")).catch(() => null))) continue;
    consumer.dependencies[name] = "file:../" + (await pack(source));
    archives.set(name, consumer.dependencies[name].slice("file:../".length));
  }
  await saveJson(consumerFile, consumer);
  const { minimumReleaseAgeExclude } = parse(await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8"));
  const config = `packages:\n  - app\n  - app/Modules/*\n  - vendor/*\noffline: true\nlinkWorkspacePackages: true\npreferWorkspacePackages: true\nminimumReleaseAgeExclude: ${JSON.stringify(minimumReleaseAgeExclude)}\n`;
  await writeFile(path.join(scratch, "pnpm-workspace.yaml"), config);
  await run("pnpm", ["install", "--offline", "--no-frozen-lockfile", "--ignore-scripts"], scratch);
  if (pkg.name !== path.basename(kit)) await rewriteDemoImports(false);
  await prepareAndCheck();
  console.log(
    "Tarball installed as a direct file dependency. SwiftPM, Android metadata and example typecheck passed.",
  );

  // Make that same tarball available to pnpm's named-version resolver without an npm registry.
  const vendor = path.join(scratch, "vendor/kit");
  await mkdir(vendor, { recursive: true });
  await run(
    "tar",
    ["-xzf", path.join(scratch, archive), "--strip-components=1", "-C", vendor],
    scratch,
  );
  if (distribution.npmPublished) delete consumer.dependencies[pkg.name];
  else consumer.dependencies[pkg.name] = "workspace:*";
  // The kit's own peers (nitro-foldable) sit next to it, where its `link:` dev dependency points,
  // and the app uses that same copy.
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    if (!archives.has(name)) continue;
    const folder = path.join(scratch, "vendor", name);
    await mkdir(folder, { recursive: true });
    await run("tar", ["-xzf", path.join(scratch, archives.get(name)), "--strip-components=1", "-C", folder], scratch);
    consumer.dependencies[name] = "workspace:*";
  }
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  base = `http://localhost:${server.address().port}/r`;
  consumer.registries = { [catalog.name]: base + "/{name}.json" };
  await saveJson(consumerFile, consumer);
  await run("pnpm", ["install", "--offline", "--no-frozen-lockfile", "--ignore-scripts"], scratch);
  if (distribution.npmPublished) {
    await assert.rejects(realpath(path.join(app, "node_modules", pkg.name)), { code: "ENOENT" });
  }
  async function add(addresses) {
    const result = await run("npx", ["--offline", "shadcn@4.23.1", "add", ...addresses, "--yes"]);
    console.log(result.match(/Created \d+ files/)?.[0] ?? result.trim());
  }
  await add([base + "/button.json"]);
  await add([base + "/close-button.json"]);
  assert.equal(await realpath(path.join(app, "node_modules", pkg.name)), await realpath(vendor));
  for (const family of ["button", "close-button", "pressable-feedback", "icon-button"]) {
    await readFile(path.join(app, "src/ui", family, "index.ts"));
  }
  await prepareAndCheck();
  await add(catalog.items.map((item) => catalog.name + "/" + item.name));
  for (const item of catalog.items) {
    const payload = await readJson(path.join(registry, item.name + ".json"));
    for (const file of payload.files) {
      const actual = await readFile(path.join(app, file.target.slice(2)), "utf8");
      assert.equal(actual.trimEnd(), file.content.trimEnd(), file.target);
    }
  }
  await rewriteDemoImports(true);
  await run("pnpm", ["run", "typecheck"]);
  for (const platform of ["ios", "android"]) {
    await run("bun", [
      "run",
      "nitro-ui",
      "bundle",
      "--platform",
      platform,
      "--output",
      path.join(scratch, platform + ".js"),
      // The example imports images and fonts, which the bundler writes as native assets.
      ...(platform === "ios"
        ? ["--asset-catalog", path.join(scratch, "Images.xcassets")]
        : ["--android-assets-dir", path.join(scratch, "android-assets")]),
    ]);
  }
  console.log(
    `All ${catalog.items.length} installed families matched their payloads. Example typecheck and both platform JS bundles passed.`,
  );
} finally {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(scratch, { recursive: true, force: true });
}
