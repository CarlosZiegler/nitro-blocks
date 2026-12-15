import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import distribution from "../packages/registry/distribution.json" with { type: "json" };
import kit from "../packages/nitro-blocks/package.json" with { type: "json" };

const oldName = /^(?:nitroui-kit|nitro-(?:foldable|observe|ota(?:-ui)?|ship|cloud-contract))(?=$|[/@])/;
const read = (file) => readFileSync(file, "utf8");
const workspace = parse(read("pnpm-workspace.yaml"));
const manifests = globSync(workspace.packages.map((pattern) => pattern + "/package.json")).map(
  (file) => JSON.parse(read(file)),
);
const unpublished = new Set(
  manifests.map(({ name }) => name).filter((name) => !name.startsWith("@")),
);
if (distribution.npmPublished) unpublished.delete(distribution.packageName);

test("only the kit can be published and age exemptions are explicit", () => {
  assert.equal(typeof distribution.npmPublished, "boolean");
  assert.equal(distribution.packageName, "nitro-blocks");
  assert.equal(kit.name, distribution.packageName);
  for (const suffix of ["foldable", "observe", "ota", "ota-ui", "ship", "cloud-contract"]) {
    const name = `${kit.name}-${suffix}`;
    assert(manifests.some((pkg) => pkg.name === name && pkg.private), name);
  }
  for (const pkg of manifests) {
    assert.equal(pkg.private, pkg.name !== distribution.packageName, pkg.name);
    for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      for (const name of Object.keys(pkg[field] ?? {})) {
        assert.doesNotMatch(name, oldName, `${pkg.name}: obsolete ${field} entry ${name}`);
      }
    }
  }
  for (const name of workspace.minimumReleaseAgeExclude) {
    assert.match(name, /^[a-z0-9-]+$/);
    assert(!unpublished.has(name), name);
  }
});

function checkSpec(spec, file, checkPublished = true) {
  const target = spec.split("npm:").at(-1);
  assert.doesNotMatch(target, oldName, `${file}: obsolete package ${spec}`);
  const [name, version = ""] = target.split("@");
  if (checkPublished && unpublished.has(name)) {
    assert.match(version, /^(workspace|file|link):/, `${file}: unpublished npm dependency ${spec}`);
  }
}

function checkDocs(text, file, checkPublished = true) {
  for (const line of text.replaceAll(/\\\r?\n/g, " ").split("\n")) {
    for (const [command, args] of line.matchAll(
      /\b(?:(?:pnpm|npm|bun|yarn)(?:\s+--filter\s+\S+)?\s+(?:add|i|install|dlx)|npx|bunx)\s+([^`;&|#]+)/g,
    )) {
      const runner = /^(?:npx|bunx|pnpm dlx) /.test(command);
      for (const arg of args.split(/\s+/)) {
        if (!arg || arg.startsWith("-")) continue;
        checkSpec(arg.replaceAll(/['"]/g, ""), file, checkPublished);
        if (runner) break; // Remaining arguments belong to the invoked CLI.
      }
    }
  }
}

test("installation docs cover the npm release and keep source builds for contributors", () => {
  const command = `bun add ${kit.name} nitro-ui-glass@${kit.peerDependencies["nitro-ui-glass"]} nitro-links@${kit.peerDependencies["nitro-links"]}`;
  for (const file of [
    "README.md",
    "packages/nitro-blocks/README.md",
    "packages/nitro-blocks/INSTALL.md",
    "packages/nitro-blocks/llms.txt",
    "packages/nitro-blocks/skills/nitro-blocks/SKILL.md",
  ]) {
    const doc = read(file);
    assert(doc.includes(command), file);
    assert(doc.includes("bun run nitro-ui prepare"), file);
  }
  for (const file of [
    "packages/nitro-blocks/INSTALL.md",
    "apps/site/content/docs/installation.mdx",
  ]) {
    assert(
      read(file).includes(
        "pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks... --filter nitro-blocks-foldable...",
      ),
      file,
    );
  }
});

test("registry items pin the kit range", () => {
  const registry = "apps/site/public/r/";
  const kitRange = `${kit.name}@^${kit.version}`;
  for (const file of ["registry.json", ...readdirSync(registry).map((name) => registry + name)]) {
    const data = JSON.parse(read(file));
    for (const item of data.items ?? [data]) {
      if (file.startsWith(registry)) assert(item.dependencies.includes(kitRange), file);
      for (const spec of [
        ...(item.dependencies ?? []),
        ...(item.devDependencies ?? []),
        ...(item.registryDependencies ?? []),
      ]) {
        if (spec !== kitRange) checkSpec(spec, file);
      }
    }
  }
});

function checkReferences(source, file) {
  // Decode the quoted imports embedded in registry JSON and translation strings.
  const text = source.replaceAll('\\"', '"');
  checkDocs(text, file, /\.(?:mdx?|txt)$/.test(file));
  // The CLI, native storage and telemetry still use their original identifiers.
  // Match module and package references, including aliases and workspace filters.
  for (const [, spec] of text.matchAll(
    /(?:\b(?:from|import|require|require\.resolve)\s*\(?\s*["']|(?:node_modules|packages)\/|--filter\s+["']?|npm:)([\w@./-]+)/g,
  )) {
    assert.doesNotMatch(spec.replace(/\.\.\.$/, ""), oldName, `${file}: obsolete reference ${spec}`);
  }
  for (const [, spec] of text.matchAll(
    /["'`](nitro[\w-]+)(?=\/|@|["']\s*:\s*"(?:workspace:|link:|file:|npm:|[0-9^~*]))/g,
  )) {
    assert.doesNotMatch(spec, oldName, `${file}: obsolete dependency ${spec}`);
  }
}

test("sources, docs and generated registry files use current package specifiers", () => {
  const files = execFileSync(
    "git",
    [
      "ls-files", "-z", "--", "apps", "packages", "docs", "skills", ".agents", ".github",
      "*.md", "*.mdx", "*llms.txt", "registry.json", "package.json",
    ],
    { encoding: "utf8" },
  );
  for (const file of files.split("\0")) {
    if (!/\.(?:[cm]?[jt]sx?|jsonc?|mdx?|txt|sh|swift|kt|py|ya?ml)$/.test(file)) continue;
    checkReferences(read(file), file);
  }
});

test("the rename guard covers imports, registry payloads, dependencies and install commands", () => {
  for (const example of [
    'export * from "nitroui-kit/runtime/button.js"',
    'require("nitro-foldable/testing")',
    JSON.stringify({ content: 'import "nitro-ota-ui"' }),
    '"nitro-cloud-contract": "workspace:*"',
    'import("nitro-ship")',
    "bun add nitro-observe",
    "pnpm --filter nitro-ota... test",
  ]) {
    assert.throws(() => checkReferences(example, "fixture"), /obsolete/);
  }
});

test("install checks distinguish local packages from npm names and ranges", () => {
  for (const spec of ["nitro-blocks-ota", "nitro-blocks-observe@latest", "nitro-blocks-foldable@^0.1.0"]) {
    assert.throws(() => checkDocs(`pnpm add -D react '${spec}'`, "fixture"), /unpublished/);
  }
  checkDocs("pnpm add 'nitro-blocks-foldable@workspace:*' file:../packages/nitro-blocks-ota", "fixture");
});
