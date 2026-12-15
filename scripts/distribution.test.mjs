import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import distribution from "../packages/registry/distribution.json" with { type: "json" };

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
  assert.equal(distribution.packageName, "nitroui-kit");
  for (const pkg of manifests) {
    assert.equal(pkg.private, pkg.name !== distribution.packageName, pkg.name);
  }
  for (const name of workspace.minimumReleaseAgeExclude) {
    assert.match(name, /^[a-z0-9-]+$/);
    assert(!unpublished.has(name), name);
  }
});

function checkSpec(spec, file) {
  const [name, version = ""] = spec.split("npm:").at(-1).split("@");
  if (unpublished.has(name)) {
    assert.match(version, /^(workspace|file|link):/, `${file}: unpublished npm dependency ${spec}`);
  }
}

function checkDocs(text, file) {
  for (const line of text.replaceAll(/\\\r?\n/g, " ").split("\n")) {
    for (const [command, args] of line.matchAll(
      /\b(?:(?:pnpm|npm|bun|yarn)(?:\s+--filter\s+\S+)?\s+(?:add|i|install|dlx)|npx|bunx)\s+([^`;&|#]+)/g,
    )) {
      const runner = /^(?:npx|bunx|pnpm dlx) /.test(command);
      for (const arg of args.split(/\s+/)) {
        if (!arg || arg.startsWith("-")) continue;
        checkSpec(arg.replaceAll(/['"]/g, ""), file);
        if (runner) break; // Remaining arguments belong to the invoked CLI.
      }
    }
  }
}

test("installation commands and registry entries never resolve unpublished names on npm", () => {
  for (const file of [
    "packages/nitroui-kit/INSTALL.md",
    "apps/site/content/docs/installation.mdx",
  ]) {
    assert(
      read(file).includes(
        "pnpm install --frozen-lockfile --ignore-scripts --filter nitroui-kit... --filter nitro-foldable...",
      ),
      file,
    );
  }
  const docs = execFileSync("git", ["ls-files", "-z", "--", "*.md", "*.mdx", "*llms.txt"], {
    encoding: "utf8",
  });
  for (const file of docs.split("\0").filter(Boolean)) checkDocs(read(file), file);
  const registry = "apps/site/public/r/";
  for (const file of ["registry.json", ...readdirSync(registry).map((name) => registry + name)]) {
    const data = JSON.parse(read(file));
    for (const item of data.items ?? [data]) {
      for (const spec of [
        ...(item.dependencies ?? []),
        ...(item.devDependencies ?? []),
        ...(item.registryDependencies ?? []),
      ]) {
        checkSpec(spec, file);
      }
    }
  }
});

test("install checks distinguish local packages from npm names and ranges", () => {
  for (const spec of ["nitro-ota", "nitro-observe@latest", "nitro-foldable@^0.1.0"]) {
    assert.throws(() => checkDocs(`pnpm add -D react '${spec}'`, "fixture"), /unpublished/);
  }
  checkDocs("pnpm add 'nitro-foldable@workspace:*' file:../packages/nitro-ota", "fixture");
});
