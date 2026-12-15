import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import Ajv from "ajv";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
const kitDir = path.join(root, "packages/nitroui-kit");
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
  const kitPkg = JSON.parse(readFileSync(path.join(kitDir, "package.json"), "utf8"));
  const expectedDep = `${kitPkg.name}@^${kitPkg.version}`;
  const indexPath = path.join(registryDir, "registry.json");
  assert(existsSync(indexPath), `Missing registry index: ${indexPath}`);

  const index = JSON.parse(readFileSync(indexPath, "utf8"));
  validateSchema("registry", index, "registry.json");
  assert(index.homepage, "registry.json must define homepage");
  const publicBase = new URL("/r/", index.homepage).href;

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

    assert.equal(item.name, summary.name);
    assert.equal(item.type, "registry:item");
    assert(item.title && item.title.length > 0, `${item.name}: missing title`);
    assert(item.description && item.description.length > 0, `${item.name}: missing description`);
    assert(
      Array.isArray(item.dependencies) && item.dependencies.includes(expectedDep),
      `${item.name}: dependencies must include ${expectedDep}`,
    );
    assert(Array.isArray(item.registryDependencies), `${item.name}: missing registryDependencies`);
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
      // Verify runtime/* imports map to real files in nitroui-kit.
      for (const match of file.content.matchAll(/from\s+["']([^"']+)["']/g)) {
        const spec = match[1];
        if (spec.startsWith(`${kitPkg.name}/runtime/`)) {
          const sub = spec.slice(`${kitPkg.name}/runtime/`.length);
          const sourceFile = sub.endsWith(".jsx")
            ? path.join(kitDir, "src", sub.replace(/\.jsx$/, ".tsx"))
            : path.join(kitDir, "src", sub.replace(/\.js$/, ".ts"));
          assert(
            existsSync(sourceFile),
            `${item.name}/${file.path}: unresolved runtime import ${spec}`,
          );
        }
      }
      totalFiles++;
    }
    itemsByName.set(item.name, item);
  }

  console.log(
    `Validated registry.json and ${itemsByName.size} registry items (${totalFiles} files) against shadcn schemas.`,
  );
  return { index, itemsByName, kitPkg, publicBase };
}

async function runShadcnE2E({ itemsByName, kitPkg, publicBase }) {
  // 3 representative components:
  // 1. separator: simple composed component with no registryDependencies
  // 2. close-button: component with transitive registryDependencies (button, icon-button, pressable-feedback)
  // 3. switch: component with native Swift/Kotlin host binding in nitroui-kit
  const targets = ["separator", "close-button", "switch"];
  assert.equal(itemsByName.get("separator").registryDependencies.length, 0);
  assert(itemsByName.get("close-button").registryDependencies.length >= 2);
  assert.equal(itemsByName.get("switch").meta?.implementation, "native");

  const scratch = await mkdtemp(path.join(root, ".registry-e2e-"));
  const appDir = path.join(scratch, "sample-app");
  const vendorDir = path.join(scratch, "vendor/nitroui-kit");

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

    // Pack the real local nitroui-kit package so pnpm resolves nitroui-kit@^0.1.0 locally
    // before npm publication without hitting the public npm registry for nitroui-kit.
    const packedName = (
      await exec("npm", ["pack", "--pack-destination", scratch], { cwd: kitDir })
    ).stdout
      .trim()
      .split("\n")
      .at(-1);
    await mkdir(vendorDir, { recursive: true });
    await exec("tar", ["-xzf", path.join(scratch, packedName), "--strip-components=1", "-C", vendorDir]);

    // Throwaway React Native / Expo-style sample app (no components.json, no registries config).
    await mkdir(path.join(appDir, "src"), { recursive: true });
    await writeFile(
      path.join(appDir, "package.json"),
      JSON.stringify(
        {
          name: "nitroui-registry-sample",
          version: "1.0.0",
          private: true,
          dependencies: {
            react: "19.3.0",
            "react-native": "0.79.0",
          },
        },
        null,
        2,
      ) + "\n",
    );
    await writeFile(
      path.join(appDir, "app.json"),
      JSON.stringify({ expo: { name: "nitroui-registry-sample", slug: "nitroui-registry-sample" } }, null, 2) +
        "\n",
    );
    await writeFile(
      path.join(appDir, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { target: "esnext", jsx: "react-jsx", strict: true } }, null, 2) + "\n",
    );
    await writeFile(
      path.join(scratch, "pnpm-workspace.yaml"),
      "packages:\n  - sample-app\n  - vendor/*\nlinkWorkspacePackages: true\npreferWorkspacePackages: true\n",
    );
    await writeFile(path.join(scratch, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    for (const component of targets) {
      const url = `${base}/${component}.json`;
      const { stdout, stderr } = await exec(
        "npx",
        ["--yes", "shadcn@latest", "add", url, "--yes"],
        {
          cwd: appDir,
          env: { ...process.env, CI: "1", npm_config_offline: "true" },
          maxBuffer: 8_000_000,
        },
      );
      const summaryLine =
        (stdout + "\n" + stderr).match(/Created \d+ files/)?.[0] ?? "installed";
      console.log(`npx shadcn@latest add ${url} -> ${summaryLine}`);
    }

    // Verify all direct and transitive families landed with exact file contents.
    const expectedFamilies = [
      "separator",
      "pressable-feedback",
      "button",
      "icon-button",
      "close-button",
      "switch",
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

    // Verify nitroui-kit native package was added and linked into node_modules.
    const updatedPkg = JSON.parse(await readFile(path.join(appDir, "package.json"), "utf8"));
    assert(
      kitPkg.name in (updatedPkg.dependencies ?? {}),
      `Expected ${kitPkg.name} in sample app dependencies`,
    );
    const linkedKit = await realpath(path.join(appDir, "node_modules", kitPkg.name));
    assert.equal(linkedKit, await realpath(vendorDir));
    assert(existsSync(path.join(linkedKit, "Package.swift")), "Native Swift package missing");
    assert(existsSync(path.join(linkedKit, "android")), "Native Android sources missing");
    assert(existsSync(path.join(linkedKit, "src/theme/index.ts")), "Theme engine missing");

    // Verify the native component copy references the native host inside nitroui-kit.
    const switchSource = await readFile(path.join(appDir, "src/ui/switch/switch.tsx"), "utf8");
    assert.match(switchSource, /nitroui-kit\/runtime\/native\//);

    console.log(
      `E2E passed: installed ${targets.join(", ")} (${expectedFamilies.length} families incl. transitive registryDependencies) with zero registry config.`,
    );
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

const validated = validateAllGeneratedItems();
if (!schemaOnly) {
  await runShadcnE2E(validated);
}
