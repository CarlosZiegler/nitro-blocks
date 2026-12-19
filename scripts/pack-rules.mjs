// Archive rules shared by the pack checks of every public package.
// Each package keeps its own allowlist and manifest checks next to its sources.
// This module has no dependencies: callers pass `entriesSync` from their own `tar` install.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const budget = 2 * 1024 * 1024;

export const forbiddenName =
  /(?:^|[\/._-])(?:__)?(?:tests?|specs?|fixtures?|mocks?|snapshots?|env|npmrc|keys?|certs?|certificates?|pem|crt|cer|der|p12|pfx|jks|keystore|pub|map|id_rsa|id_ed25519)(?:__)?(?:[\/._-]|$)/i;

export const denied = [
  /\/(?:Users|home|root|tmp|private\/var|Volumes|var\/folders|opt|workspace|builds|mnt)\//i,
  /(?:^|[\s"'\x60(=:])\/(?!docs\/)[a-z_][\w.-]*(?:\/[\w.-]+|(?=["\x27\x60\s)]|$))/im,
  /\b[a-z]:[\\/]|file:\/\/[^"'\s)]|\\\\[\w.-]+\\|~\//i,
  /\blocalhost\b|\b[\w-]+\.(?:internal|lan|corp)\b|\b[\w.-]+\.local(?=[:/\s"'\x60]|$)/i,
  /\b(?:(?:127|10)\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b|\[::1\]/,
  /-----BEGIN [^-]*(?:PRIVATE KEY|CERTIFICATE)-----|sourceMappingURL\s*=/i,
];

/** Directories that only hold build output or tool state, at any depth (`android/build.gradle` is a file). */
export const buildOutput =
  /(?:^|\/)(?:\.?build|dist|out|DerivedData|DerivedSources|intermediates|\.cxx|\.externalNativeBuild|\.gradle|\.swiftpm|Pods|xcuserdata|node_modules|coverage)\//i;

/** Rejects unsafe names, build output, paths outside `allowed` and local or secret content. */
export function checkArchivePath(path, text, allowed) {
  assert(!forbiddenName.test(path), `Forbidden filename: ${path}`);
  assert(!buildOutput.test(path), `Build output: ${path}`);
  assert(
    !/(?:^|\/)\.{1,2}(?:\/|$)|[\\\x00-\x1f]/.test(path) && allowed.some((rule) => rule.test(path)),
    `Outside allowlist: ${path}`,
  );
  const contents = text.replaceAll("\\/", "/");
  assert(!denied.some((rule) => rule.test(contents)), `Local path or denied content in ${path}`);
}

const generated = "nitrogen/generated";
const languages = new Set(["swift", "kotlin", "c++"]);

/**
 * The files Nitrogen generates for the module named in `nitro.json` and each class in
 * `hybrid-classes.json`: the JS module and declarations behind `#nitro/<Class>`, the Swift and
 * Kotlin specs with their C++ bridges, and the per-platform autolinking entry points.
 */
export function requiredBindings(nitro, hybridClasses) {
  const appleModule = nitro?.apple?.moduleName;
  const androidLibrary = nitro?.android?.cxxLibName;
  const namespace = nitro?.android?.namespace;
  assert(appleModule && androidLibrary && Array.isArray(namespace), "Invalid nitro.json");
  const kotlin = ["com/margelo/nitro", ...namespace].join("/");
  const classes = Object.entries(hybridClasses?.classes ?? {});
  assert(classes.length, "Missing bindings: hybrid-classes.json lists no classes");
  const paths = [
    `apple/${appleModule}Autolinking.mm`,
    `apple/${appleModule}Autolinking.cpp`,
    `apple/${appleModule}-Swift-Cxx-Bridge.cpp`,
    `android/${androidLibrary}+autolinking.cmake`,
    `android/${androidLibrary}+autolinking.gradle`,
    `android/${androidLibrary}OnLoad.cpp`,
  ];
  for (const [name, platforms] of classes) {
    assert(/^\w+$/.test(name), `Invalid hybrid class: ${name}`);
    const spec = `Hybrid${name}Spec`;
    paths.push(`shared/javascript/${name}.cjs`, `shared/javascript/${name}.d.cts`);
    const apple = platforms.apple?.language;
    const android = platforms.android?.language;
    for (const language of [apple, android]) {
      assert(language === undefined || languages.has(language), `Unknown language for ${name}`);
    }
    assert(apple || android, `No platform for ${name}`);
    if (apple === "swift") {
      paths.push(
        `apple/swift/${spec}.swift`,
        `apple/swift/${spec}_cxx.swift`,
        `apple/c++/${spec}Swift.cpp`,
      );
    }
    if (android === "kotlin") {
      paths.push(`android/kotlin/${kotlin}/${spec}.kt`, `android/c++/J${spec}.cpp`);
    }
    if (apple === "c++" || android === "c++") paths.push(`shared/c++/${spec}.cpp`);
  }
  return paths.map((path) => `${generated}/${path}`);
}

/** Requires the generated bindings, and a module plus declarations for every `#nitro/*` import in `src`. */
function checkBindings(pkg, files, texts, nitroImports) {
  const read = (path) => {
    assert(texts.has(path), `Missing bindings: ${path}. Run the package build first.`);
    return JSON.parse(texts.get(path));
  };
  const required = requiredBindings(read("nitro.json"), read(`${generated}/hybrid-classes.json`));
  const target = pkg.imports?.["#nitro/*"];
  assert(nitroImports.size === 0 || typeof target === "string", "Missing #nitro/* import map");
  for (const name of nitroImports) {
    const module = target.replace("*", name).slice(2);
    required.push(module, module.replace(/\.cjs$/, ".d.cts"));
  }
  for (const path of required) {
    assert(files.has(path), `Missing bindings: ${path}. Run the package build first.`);
  }
}

/**
 * Checks the size and hashes against an optional `npm pack --json` report, then every entry.
 * `checkFile(path, text)` validates each entry and `checkManifest(pkg)` the packed package.json.
 */
export function checkArchive(tarball, report, { entriesSync, checkFile, checkManifest }) {
  const size = tarball.length;
  assert(size > 0 && size <= budget, `Invalid tarball size: ${size} bytes (limit ${budget})`);
  const shasum = createHash("sha1").update(tarball).digest("hex");
  const integrity = "sha512-" + createHash("sha512").update(tarball).digest("base64");
  if (report !== undefined) {
    assert.equal(report.length, 1, "Expected one npm pack result");
    assert.equal(size, report[0].size, "npm pack size mismatch");
    assert.equal(shasum, report[0].shasum, "npm pack shasum mismatch");
    assert.equal(integrity, report[0].integrity, "npm pack integrity mismatch");
  }

  const files = new Map();
  const texts = new Map();
  const nitroImports = new Set();
  const lowerPaths = new Set();
  let unpackedSize = 0;
  let pkg;
  for (const entry of entriesSync(tarball, { strict: true })) {
    assert.equal(entry.type, "File", `Unexpected entry type: ${entry.path}`);
    assert(entry.path.startsWith("package/"), `Unexpected archive path: ${entry.path}`);
    const path = entry.path.slice("package/".length);
    assert(!lowerPaths.has(path.toLowerCase()), `Duplicate path: ${path}`);
    lowerPaths.add(path.toLowerCase());
    const contents = entry.text();
    checkFile(path, contents);
    if (path === "nitro.json" || path === `${generated}/hybrid-classes.json`) {
      texts.set(path, contents);
    }
    if (path.startsWith("src/")) {
      for (const [, name] of contents.matchAll(/["'\x60]#nitro\/([^"'\x60]+)["'\x60]/g)) {
        nitroImports.add(name);
      }
    }
    if (path === "package.json") {
      pkg = JSON.parse(contents);
      checkManifest(pkg);
    }
    files.set(path, entry.size);
    unpackedSize += entry.size;
  }
  assert(pkg, "Missing package.json");
  for (const entry of Object.values(pkg.exports ?? {})) {
    if (!entry.includes("*")) assert(files.has(entry.slice(2)), `Missing export: ${entry}`);
  }
  checkBindings(pkg, files, texts, nitroImports);
  return { id: `${pkg.name}@${pkg.version}`, files, size, unpackedSize, shasum, integrity };
}

function print(pack) {
  for (const [path, size] of pack.files) console.log(`${size}\t${path}`);
  console.log(
    `${pack.id}: ${pack.files.size} files, ${pack.size}/${budget} bytes packed, ${pack.unpackedSize} unpacked`,
  );
  console.log(`shasum (SHA-1): ${pack.shasum}`);
  console.log(`integrity (SHA-512): ${pack.integrity}`);
}

/**
 * CLI entry point: `pack-check [tarball report]`. Release CI passes its own archive and report.
 * Without arguments, local checks and PRs pack a disposable archive of `cwd`.
 */
export function runPackCheck(cwd, checkPack, [file, report] = process.argv.slice(2)) {
  if (file) {
    print(
      checkPack(readFileSync(file), report ? JSON.parse(readFileSync(report, "utf8")) : undefined),
    );
    return;
  }
  const dest = mkdtempSync(join(tmpdir(), "nitro-pack-"));
  try {
    const result = execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", dest],
      { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
    );
    const pack = JSON.parse(result);
    print(checkPack(readFileSync(join(dest, pack[0].filename)), pack));
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
}
