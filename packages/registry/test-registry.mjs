import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import distribution from "./distribution.json" with { type: "json" };
import Ajv from "ajv";
import { moduleSources, requiredPackages, resolveSource } from "./imports.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
const kitDir = path.join(root, "packages", distribution.packageName);
const registryDir = path.join(root, "apps/site/public/r");
const schemasDir = fileURLToPath(new URL("./schemas", import.meta.url));
const schemaBase = "https://ui.shadcn.com/schema/";
const schemaOnly = process.argv.includes("--schema-only");

const ajv = new Ajv({ strict: false, allErrors: true });
ajv.addMetaSchema(
  ajv.getSchema("http://json-schema.org/draft-07/schema").schema,
  "https://json-schema.org/draft-07/schema",
);
for (const name of ["registry-item", "registry"]) {
  ajv.addSchema(
    JSON.parse(readFileSync(path.join(schemasDir, `${name}.json`), "utf8")),
    `${schemaBase}${name}.json`,
  );
}

function validateSchema(name, value, label) {
  assert(
    ajv.validate(`${schemaBase}${name}.json`, value),
    `Schema validation failed for ${label}: ${ajv.errorsText()}`,
  );
}

function validateAllGeneratedItems() {
  const source = JSON.parse(readFileSync(path.join(root, "registry.json"), "utf8"));
  assert.equal(source.homepage, "https://nitroblocks.dev", "Unexpected registry homepage");
  const kitPkg = JSON.parse(readFileSync(path.join(kitDir, "package.json"), "utf8"));
  assert.equal(kitPkg.name, distribution.packageName);
  const expectedDep = `${kitPkg.name}@^${kitPkg.version}`;
  const indexPath = path.join(registryDir, "registry.json");
  assert(existsSync(indexPath), `Missing registry index: ${indexPath}`);

  const index = JSON.parse(readFileSync(indexPath, "utf8"));
  validateSchema("registry", index, "registry.json");
  assert.equal(index.homepage, source.homepage, "Unexpected generated registry homepage");
  const publicBase = source.homepage + "/r/";

  const jsonFiles = readdirSync(registryDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const itemNames = index.items.map((item) => item.name).sort();
  assert.deepEqual(
    jsonFiles,
    ["registry", ...itemNames].map((n) => `${n}.json`).sort(),
    "Output directory files must match registry.json items",
  );

  const itemsByName = new Map();
  let totalFiles = 0;
  for (const summary of index.items) {
    const itemPath = path.join(registryDir, `${summary.name}.json`);
    const item = JSON.parse(readFileSync(itemPath, "utf8"));
    validateSchema("registry-item", item, `${summary.name}.json`);

    for (const entry of [item, summary]) {
      for (const key of ["devDependencies", "envVars", "tailwind", "css", "docs"]) {
        assert(!Object.hasOwn(entry, key), `${summary.name}: forbidden field ${key}`);
      }
    }
    assert.equal(item.name, summary.name);
    assert.equal(item.type, "registry:item");
    assert(item.title && item.title.length > 0, `${item.name}: missing title`);
    assert(item.description && item.description.length > 0, `${item.name}: missing description`);
    assert(Array.isArray(item.registryDependencies), `${item.name}: missing registryDependencies`);
    assert.deepEqual(summary.registryDependencies, item.registryDependencies, item.name);
    assert(Array.isArray(item.files) && item.files.length > 0, `${item.name}: must include files`);

    for (const dep of item.registryDependencies) {
      assert(
        dep.startsWith(publicBase) && dep.endsWith(".json"),
        `${item.name}: registryDependency must be a full public URL (${dep})`,
      );
      const depName = dep.slice(publicBase.length, -".json".length);
      assert(
        itemNames.includes(depName),
        `${item.name}: registryDependency points to unknown item ${depName}`,
      );
    }

    for (const file of item.files) {
      assert(
        typeof file.content === "string" && file.content.trim().length > 0,
        `${item.name}: empty content for ${file.path}`,
      );
      assert(
        file.target?.startsWith(`~/src/ui/${item.name}/`),
        `${item.name}: unexpected target ${file.target}`,
      );
      totalFiles++;
    }
    const expected = requiredPackages(item.files, kitDir, kitPkg);
    expected.unshift(expectedDep);
    assert.deepEqual(item.dependencies, expected, `${item.name}: package dependencies`);
    assert.deepEqual(summary.dependencies, item.dependencies, `${item.name}: index dependencies`);
    itemsByName.set(item.name, item);
  }

  const linkButton = itemsByName.get("link-button");
  for (const name of ["nitro-links", "nitro-ui-glass"]) {
    assert(linkButton.dependencies.includes(`${name}@${kitPkg.peerDependencies[name]}`), name);
  }
  console.log(
    `Validated registry.json and ${itemsByName.size} registry items (${totalFiles} files) against shadcn schemas.`,
  );
  return { index, itemsByName, kitPkg, publicBase };
}

function validateResolverPortability({ itemsByName, publicBase }) {
  const sourceRoot = root.replaceAll("\\", "/");
  const familyByFile = new Map();
  for (const { name, files } of itemsByName.values()) {
    for (const file of files) familyByFile.set(path.posix.join(sourceRoot, file.path), name);
  }

  let withDependencies = 0;
  for (const { name, files, registryDependencies } of itemsByName.values()) {
    const dependencies = new Set();
    for (const file of files) {
      // Read the original imports before the build rewrites shared and native modules.
      const source = path.posix.join(sourceRoot, file.path);
      for (const { value } of moduleSources(readFileSync(source, "utf8"))) {
        if (!value.startsWith(".")) continue;
        const posix = resolveSource(source, value);
        const windows = resolveSource(path.win32.normalize(source), path.win32.normalize(value));
        assert.equal(windows, posix, `${file.path}: ${value}`);
        assert(!windows.includes("\\"), `Expected POSIX path: ${windows}`);
        const family = familyByFile.get(windows);
        if (family && family !== name) dependencies.add(`${publicBase}${family}.json`);
      }
    }
    assert.deepEqual([...dependencies].sort(), registryDependencies, `${name}: registryDependencies`);
    if (dependencies.size) withDependencies++;
  }
  assert.equal(itemsByName.size, 89);
  assert.equal(withDependencies, 28);
  console.log(
    `POSIX and win32 inputs matched for ${itemsByName.size} families, ${withDependencies} with registryDependencies.`,
  );
}

async function runShadcnE2E({ itemsByName, kitPkg, publicBase }) {
  const shadcn = "shadcn@4.24.1";
  const sdk = kitPkg.peerDependencies["nitro-ui-renderer"];
  const targets = ["separator", "close-button", "switch", "link-button"];
  assert.equal(itemsByName.get("separator").registryDependencies.length, 0);
  assert(itemsByName.get("close-button").registryDependencies.length >= 2);
  assert.equal(itemsByName.get("switch").meta?.implementation, "native");

  const scratch = await mkdtemp(path.join(tmpdir(), "registry-e2e-"));
  const appName = "RegistryTest";
  const appDir = path.join(scratch, appName);
  const run = (command, args, cwd = appDir) =>
    exec(command, args, { cwd, env: { ...process.env, CI: "1" }, maxBuffer: 8_000_000 });

  let base = "";
  const server = http.createServer(async (req, res) => {
    if (!req.url || !/^\/r\/[a-z0-9-]+\.json$/.test(req.url)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const payload = (await readFile(path.join(registryDir, path.basename(req.url)), "utf8"))
        .replaceAll(publicBase, `${base}/`);
      res
        .writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
        })
        .end(payload);
    } catch {
      res.writeHead(404).end();
    }
  });

  try {
    await new Promise((resolve, reject) =>
      server.once("error", reject).listen(0, "127.0.0.1", resolve),
    );
    base = `http://127.0.0.1:${server.address().port}/r`;

    await run("bunx", [`create-nitro-ui@${sdk}`, appName], scratch);
    // The starter includes both modules. Require the registry to restore them.
    await run("bun", ["remove", "nitro-links", "nitro-ui-glass"]);
    const release = `${kitPkg.name}@${kitPkg.version}`;
    let archive;
    if (distribution.npmPublished) {
      await run("bun", ["add", release]);
    } else {
      const vendor = path.join(appDir, "vendor");
      await mkdir(vendor);
      const { stdout: packed } = await run("npm", ["pack", "--pack-destination", vendor], kitDir);
      archive = "./vendor/" + packed.trim().split("\n").at(-1);
      // Keep shadcn's caret range pointed at the local build.
      await run("npm", ["pkg", "set", `resolutions.${kitPkg.name}=file:${archive}`]);
      await run("bun", ["add", archive]);
    }
    const appManifest = () => JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));
    const before = appManifest();
    assert(before.dependencies[kitPkg.name], "Install the kit before running shadcn");
    assert(!before.dependencies["nitro-links"] && !before.dependencies["nitro-ui-glass"]);

    for (const component of targets) {
      const url = `${base}/${component}.json`;
      const { stdout, stderr } = await run("npx", ["--yes", shadcn, "add", url, "--yes"]);
      const summaryLine =
        (stdout + "\n" + stderr).match(/Created \d+ files/)?.[0] ?? "installed";
      console.log(`npx ${shadcn} add ${url} -> ${summaryLine}`);
    }

    // Verify all direct and transitive families landed with exact file contents.
    const expectedFamilies = [
      "separator",
      "pressable-feedback",
      "button",
      "icon-button",
      "close-button",
      "switch",
      "link-button",
    ];
    for (const family of expectedFamilies) {
      const item = itemsByName.get(family);
      assert(item, `Missing expected family ${family}`);
      for (const file of item.files) {
        const installedPath = path.join(appDir, file.target.slice(2));
        const installed = await readFile(installedPath, "utf8");
        assert.equal(
          installed.trimEnd(),
          file.content.trimEnd(),
          `Copied content mismatch for ${file.target}`,
        );
      }
    }

    // Check both the requested range and what Bun actually installed after shadcn.
    const updatedPkg = appManifest();
    assert.equal(updatedPkg.dependencies[kitPkg.name], `^${kitPkg.version}`);
    assert.equal(updatedPkg.resolutions?.[kitPkg.name], archive ? `file:${archive}` : undefined);
    const linkedKit = await realpath(path.join(appDir, "node_modules", kitPkg.name));
    const installedKit = JSON.parse(await readFile(path.join(linkedKit, "package.json")));
    assert.equal(installedKit.name, kitPkg.name);
    assert.equal(installedKit.version, kitPkg.version);
    for (const name of ["nitro-links", "nitro-ui-glass"]) {
      assert(name in updatedPkg.dependencies, `Missing direct app dependency: ${name}`);
      const installed = JSON.parse(await readFile(path.join(appDir, "node_modules", name, "package.json")));
      assert.equal(installed.version, kitPkg.peerDependencies[name]);
    }
    assert(existsSync(path.join(linkedKit, "Package.swift")), "Native Swift package missing");
    assert(existsSync(path.join(linkedKit, "android")), "Native Android sources missing");
    assert(existsSync(path.join(linkedKit, "src/theme/index.ts")), "Theme engine missing");

    // Verify the native component copy references the native host inside nitro-blocks.
    const switchSource = await readFile(path.join(appDir, "src/ui/switch/switch.tsx"), "utf8");
    assert(switchSource.includes(`${kitPkg.name}/runtime/native/`));

    await writeFile(path.join(appDir, "src/App.tsx"), `
import { ThemeProvider } from "${kitPkg.name}/theme";
import { LinkButton } from "./ui/link-button";
import { Switch } from "./ui/switch";

export function App() {
  return (
    <ThemeProvider scheme="light">
      <LinkButton.Root label="Docs" href="https://nitro-ui.com" />
      <Switch.Root label="Notifications" />
    </ThemeProvider>
  );
}
`);
    const prepared = await run("bun", ["run", "nitro-ui", "prepare"]);
    console.log(prepared.stdout.trim());
    const { modules } = JSON.parse(await readFile(path.join(appDir, ".nitro/android/packages.json")));
    const controls = modules.find((module) => module.name === "KitControls");
    assert(controls, "prepare missed KitControls");
    assert.equal(await realpath(controls.directory), linkedKit);
    console.log(`KitControls resolved from ${release} (${archive ?? "npm"}).`);
    for (const name of ["NitroGlass", "NitroLinks"]) {
      assert(modules.some((module) => module.name === name), `prepare missed ${name}`);
    }
    await run("bun", ["run", "typecheck"]);
    await run("bun", ["run", "nitro-ui", "bundle", "--platform", "android", "--release",
      "--android-assets-dir", "assets", "--output", "main.hbc"]);
    console.log(`NitroUI ${sdk}: prepare, typecheck and Android release bundle passed.`);
    console.log(
      `E2E passed: installed ${targets.join(", ")} (${expectedFamilies.length} families incl. transitive registryDependencies) with zero registry config.`,
    );
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

const validated = validateAllGeneratedItems();
validateResolverPortability(validated);
if (!schemaOnly) {
  await runShadcnE2E(validated);
}
