import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { posix as path } from "node:path";
import { fileURLToPath } from "node:url";
import { moduleSources, registryPath, requiredPackages, resolveSource } from "./imports.mjs";
import Ajv from "ajv";
import { catalog as kitCatalog } from "../nitroui-kit/src/catalog.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
process.chdir(root);
const kit = "packages/nitroui-kit";
const manifest = JSON.parse(readFileSync(path.join(kit, "package.json")));
const license = readFileSync(path.join(kit, "LICENSE"), "utf8").trimEnd();
assert.equal(license, readFileSync("LICENSE", "utf8").trimEnd(), "Kit and repository license");
const licenseHeader = "/*\n" + license + "\n*/\n\n";
const src = path.join(kit, "src");
const components = path.join(src, "components");
const output = "apps/site/public/r";
const { packageName, npmPublished } = JSON.parse(readFileSync(new URL("./distribution.json", import.meta.url)));
const source = JSON.parse(readFileSync("registry.json"));
assert.equal(source.homepage, "https://nitroui.zietec.dev", "Unexpected registry homepage");
const registryBaseUrl = source.homepage + "/r";
const catalogBySlug = new Map(kitCatalog.map((entry) => [entry.slug, entry]));
const schema = "https://ui.shadcn.com/schema/";
const check = process.argv.includes("--check");
const outputs = [output];
if (check && process.argv.includes("--dist")) outputs.push("apps/site/dist/client/r");
const families = readdirSync(components, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const ajv = new Ajv({ strict: false, allErrors: true });
ajv.addMetaSchema(
  ajv.getSchema("http://json-schema.org/draft-07/schema").schema,
  "https://json-schema.org/draft-07/schema",
);
for (const name of ["registry-item", "registry"]) {
  ajv.addSchema(
    JSON.parse(readFileSync(new URL(`./schemas/${name}.json`, import.meta.url))),
    schema + name + ".json",
  );
}

function validate(name, value) {
  assert(ajv.validate(schema + name + ".json", value), ajv.errorsText());
}

function emit(file, value) {
  const contents = JSON.stringify(value, null, 2) + "\n";
  if (check) assert.equal(readFileSync(file, "utf8") === contents, true, `Stale output: ${file}`);
  else writeFileSync(file, contents);
}

// npm reads literal manifest fields. Keep the existing app import alias on a public rename.
function syncManifest(file, update) {
  const before = readFileSync(file, "utf8");
  const document = JSON.parse(before);
  const original = JSON.stringify(document);
  update(document);
  if (JSON.stringify(document) === original) return;
  const after = JSON.stringify(document, null, 2) + "\n";
  if (check) assert.equal(after, before, `Run the registry build to sync ${file}`);
  else writeFileSync(file, after);
}
syncManifest(path.join(kit, "package.json"), (pkg) => {
  pkg.name = packageName;
});
const workspaceAlias = path.basename(kit);
syncManifest("apps/example/package.json", (app) => {
  app.dependencies[workspaceAlias] =
    packageName === workspaceAlias ? "workspace:*" : `workspace:${packageName}@*`;
});

// View registrations and decorated classes must be evaluated in the native package exactly once.
function isNativeBinding(file) {
  return file.endsWith(".nitro.ts") || path.basename(file).startsWith("native-");
}

const publicPaths = new Map(
  Object.entries(manifest.exports).map(([key, file]) => [path.join(kit, registryPath(file)), key.slice(2)]),
);
function buildFamily(definition) {
  assert.deepEqual(Object.keys(definition).sort(), ["files", "name", "type"]);
  assert.equal(definition.type, "registry:item");
  const { name } = definition;
  const folder = path.join(components, name);
  assert(existsSync(path.join(folder, "index.ts")), `Missing family entry point: ${name}`);
  const dependencies = new Set();
  const expectedFiles = readdirSync(folder, { recursive: true })
    .map(registryPath)
    .sort()
    .filter((file) => /\.tsx?$/.test(file) && !isNativeBinding(file))
    .map((file) => path.join(folder, file));
  assert.deepEqual(
    definition.files.map((file) => file.path).sort(),
    expectedFiles,
    `Source list for ${name}`,
  );
  // Third-party notices next to a family's sources (`LICENSE.<name>`) ship in every file's header.
  const notices = readdirSync(folder)
    .filter((file) => file.startsWith("LICENSE."))
    .sort()
    .map((file) => readFileSync(path.join(folder, file), "utf8").trimEnd());
  const header = notices.length
    ? "/*\n" + [license, ...notices.map((notice) => "Third-party notice:\n\n" + notice)].join("\n\n") + "\n*/\n\n"
    : licenseHeader;
  const files = definition.files.map((file) => {
    assert.deepEqual(Object.keys(file).sort(), ["path", "target", "type"]);
    assert.equal(file.type, "registry:file");
    const sourcePath = file.path;
    assert.equal(file.target, "~/src/ui/" + path.relative(components, sourcePath));
    let content = readFileSync(sourcePath, "utf8");
    // Replace only module specifiers. All other bytes, including comments and JSX, stay intact.
    for (const literal of moduleSources(content).toReversed()) {
      if (!literal.value.startsWith(".")) continue;
      const resolved = resolveSource(sourcePath, literal.value);
      const relative = path.relative(components, resolved);
      const [family] = relative.split(path.sep);
      if (families.includes(family) && !isNativeBinding(resolved)) {
        if (family !== name) dependencies.add(family);
        continue;
      }
      const subpath =
        publicPaths.get(resolved) ??
        "runtime/" + path.relative(src, resolved).replace(/\.ts(x?)$/, ".js$1");
      content =
        content.slice(0, literal.start) +
        JSON.stringify(packageName + "/" + subpath) +
        content.slice(literal.end);
    }
    return { path: sourcePath, type: file.type, target: file.target, content: header + content };
  });
  const catalogEntry = catalogBySlug.get(name);
  assert(catalogEntry, `Missing catalog entry for registry family: ${name}`);
  const item = {
    $schema: schema + "registry-item.json",
    name,
    type: definition.type,
    files,
    title: catalogEntry.name,
    description: catalogEntry.summary,
    categories: [catalogEntry.category],
    meta: {
      license: manifest.license,
      implementation: catalogEntry.implementation,
    },
    dependencies: [
      ...(npmPublished ? [`${packageName}@^${manifest.version}`] : []),
      ...requiredPackages(files, kit, { ...manifest, name: packageName }),
    ],
    registryDependencies: [...dependencies]
      .sort()
      .map((dep) => `${registryBaseUrl}/${dep}.json`),
  };
  validate("registry-item", item);
  return item;
}

assert.deepEqual(Object.keys(source).sort(), ["$schema", "homepage", "items", "name"]);
validate("registry", source);
assert.deepEqual(source.items.map((item) => item.name).sort(), families, "Family coverage");
const items = source.items.map(buildFamily);
const byName = new Map(items.map((item) => [item.name, item]));
const registryPrefix = registryBaseUrl + "/";
function visit(item, ancestors = []) {
  assert(!ancestors.includes(item.name), `Registry dependency cycle: ${[...ancestors, item.name]}`);
  for (const url of item.registryDependencies) {
    assert(
      url.startsWith(registryPrefix) && url.endsWith(".json"),
      `Registry dependency must be a full public URL under ${registryPrefix}: ${url}`,
    );
    const dependency = byName.get(url.slice(registryPrefix.length, -".json".length));
    assert(dependency, `Unknown registry dependency: ${url}`);
    visit(dependency, [...ancestors, item.name]);
  }
}
items.forEach((item) => visit(item));

const catalog = {
  $schema: source.$schema,
  name: source.name,
  homepage: source.homepage,
  items: items.map(({ files, ...item }) => ({
    ...item,
    files: files.map(({ content, ...metadata }) => metadata),
  })),
};
validate("registry", catalog);
const expectedOutput = new Set(["registry", ...families].map((name) => name + ".json"));
if (!check) {
  mkdirSync(output, { recursive: true });
  for (const existing of readdirSync(output)) {
    if (!expectedOutput.has(existing)) rmSync(path.join(output, existing), { force: true });
  }
}
for (const directory of outputs) {
  emit(path.join(directory, "registry.json"), catalog);
  for (const item of items) emit(path.join(directory, item.name + ".json"), item);
  assert.deepEqual(readdirSync(directory).sort(), [...expectedOutput].sort());
}
console.log(
  `${check ? "Verified" : "Built"} ${items.length} families, ${items.flatMap((item) => item.files).length} source files and their registry dependencies.`,
);
