import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { posix as path } from "node:path";
import { parse } from "@babel/parser";

// Registry paths double as lookup keys for family files and public exports.
export function registryPath(file) {
  return file.replaceAll("\\", "/");
}

export function moduleSources(content) {
  const { program } = parse(content, {
    sourceType: "module",
    createImportExpressions: true,
    plugins: ["typescript", "jsx", "decorators-legacy"],
  });
  // Check references before they can be aliased, destructured or used in a sequence.
  function isRequireKey(key) {
    if (key?.type === "StringLiteral") return key.value === "require";
    return (
      key?.type === "TemplateLiteral" &&
      key.expressions.length === 0 &&
      key.quasis[0].value.cooked === "require"
    );
  }
  function check(node) {
    if (!node || typeof node !== "object") return;
    if (
      node.type === "ImportExpression" ||
      node.type === "TSExternalModuleReference" ||
      (node.type === "Identifier" && node.name === "require") ||
      isRequireKey(node.property) ||
      isRequireKey(node.key)
    ) {
      throw new Error(
        `Only static imports are allowed in registry sources (line ${node.loc.start.line})`,
      );
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(check);
      else if (child?.type) check(child);
    }
  }
  check(program);
  return program.body.flatMap((statement) => statement.source ? [statement.source] : []);
}

export function resolveSource(file, specifier) {
  const target = path.join(path.dirname(registryPath(file)), registryPath(specifier));
  const candidates = [
    target + ".ts",
    target + ".tsx",
    path.join(target, "index.ts"),
    path.join(target, "index.tsx"),
  ];
  const resolved = candidates.find(existsSync);
  assert(resolved, `Unresolved import ${specifier} in ${file}`);
  return resolved;
}

// NitroUI discovers native modules from direct app dependencies. Follow shared
// kit exports (including the theme) as well as the imports in the copied files.
const runtimeImports = new Map();
export function requiredPackages(files, kitDir, manifest) {
  const packages = new Set();
  const visited = new Set();
  function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    if (!runtimeImports.has(file)) {
      runtimeImports.set(file, moduleSources(readFileSync(file, "utf8")).map((s) => s.value));
    }
    for (const spec of runtimeImports.get(file)) {
      if (spec.startsWith("#nitro/") || spec.endsWith(".svg")) continue;
      if (spec.startsWith(".")) visit(resolveSource(file, spec));
      else addPackage(spec, file);
    }
  }
  function addPackage(spec, file) {
    const name = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
    if (name === manifest.name) {
      const key = "." + spec.slice(name.length);
      const target = key.startsWith("./runtime/")
        ? key.replace("./runtime/", "./src/").replace(/\.js(x?)$/, ".ts$1")
        : manifest.exports[key];
      assert(target, `Missing kit export ${spec} in ${file}`);
      visit(path.join(registryPath(kitDir), registryPath(target)));
      return;
    }
    const version = manifest.peerDependencies[name] ?? manifest.dependencies?.[name];
    assert(version, `No kit dependency version for ${spec} in ${file}`);
    packages.add(`${name}@${version}`);
  }
  for (const file of files) {
    for (const { value } of moduleSources(file.content)) {
      // Relative imports stay within this family or its registryDependencies.
      if (!value.startsWith(".")) addPackage(value, file.path);
    }
  }
  return [...packages].sort();
}
