// Archive rules shared by the pack checks of every public package.
// Each package keeps its own allowlist and manifest checks next to its sources.
// This module has no dependencies: callers pass `entriesSync` from their own `tar` install.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";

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
 * Kotlin specs with their C++ bridges and bridge headers, and the per-platform autolinking
 * entry points.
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
        `apple/c++/include/${appleModule}/private/${spec}Swift.hpp`,
      );
    }
    if (android === "kotlin") {
      paths.push(
        `android/kotlin/${kotlin}/${spec}.kt`,
        `android/c++/J${spec}.cpp`,
        // Nitrogen names every C++ header directory after the Apple module, Android's included.
        `android/c++/include/${appleModule}/private/J${spec}.hpp`,
      );
    }
    if (apple === "c++" || android === "c++") {
      paths.push(`shared/c++/${spec}.cpp`, `shared/c++/include/${appleModule}/${spec}.hpp`);
    }
  }
  return paths.map((path) => `${generated}/${path}`);
}

/**
 * Archive paths of the `target_sources` and `target_include_directories` entries in a generated
 * `+autolinking.cmake`, resolved against the directory that holds it.
 */
export function cmakeInputs(path, text) {
  const base = posix.dirname(path);
  const block = (command) => {
    const match = text.match(new RegExp(`\\b${command}\\([^)]*\\)`));
    assert(match, `Missing ${command} in ${path}`);
    return [...match[0].matchAll(/"\$\{CMAKE_CURRENT_LIST_DIR\}\/([^"]+)"/g)].map(([, entry]) => {
      const resolved = posix.normalize(posix.join(base, entry));
      assert(!resolved.startsWith("../"), `CMake input outside the package in ${path}: ${entry}`);
      return resolved;
    });
  };
  const sources = block("target_sources");
  assert(sources.length, `No target_sources in ${path}`);
  return { sources, includes: block("target_include_directories") };
}

/**
 * Requires the generated bindings, a module plus declarations for every `#nitro/*` import in
 * `src`, and every source file and include directory the Android autolinking CMake names.
 */
function checkBindings(pkg, files, texts, nitroImports) {
  const read = (path) => {
    assert(texts.has(path), `Missing bindings: ${path}. Run the package build first.`);
    return texts.get(path);
  };
  // Strict JSON, as Nitrogen reads it: a leading byte order mark is invalid.
  const json = (path) => {
    try {
      return JSON.parse(read(path));
    } catch (error) {
      if (error instanceof SyntaxError) assert.fail(`Invalid JSON: ${path}`);
      throw error;
    }
  };
  const nitro = json("nitro.json");
  const required = requiredBindings(nitro, json(`${generated}/hybrid-classes.json`));
  const target = pkg.imports?.["#nitro/*"];
  assert(nitroImports.size === 0 || typeof target === "string", "Missing #nitro/* import map");
  for (const name of nitroImports) {
    const module = target.replace("*", name).slice(2);
    required.push(module, module.replace(/\.cjs$/, ".d.cts"));
  }
  for (const path of required) {
    assert(files.has(path), `Missing bindings: ${path}. Run the package build first.`);
  }
  const cmake = `${generated}/android/${nitro.android.cxxLibName}+autolinking.cmake`;
  const { sources, includes } = cmakeInputs(cmake, read(cmake));
  for (const path of sources) {
    assert(files.has(path), `Missing bindings: ${path} (listed in ${cmake}).`);
  }
  for (const dir of includes) {
    assert(
      [...files.keys()].some((path) => path.startsWith(`${dir}/`)),
      `Missing bindings: include directory ${dir} (listed in ${cmake}) is empty.`,
    );
  }
}

const isGenerated = (path) => path.startsWith(`${generated}/`);

/**
 * Runs `generate` on the packed files outside `nitrogen/generated` and compares bytes: the
 * generator must leave every packed file as it is and create nothing outside
 * `nitrogen/generated`, and `nitrogen/generated` in the archive must be exactly what it produces,
 * with no file missing, none extra and none stale.
 */
function checkGenerated(bytes, generate) {
  const output = generate(new Map([...bytes].filter(([path]) => !isGenerated(path))));
  for (const [path, contents] of bytes) {
    if (isGenerated(path)) {
      assert(output.has(path), `Unexpected generated file: ${path}`);
    } else {
      const after = output.get(path);
      assert(after && contents.equals(after), `Spec changed by generator: ${path}`);
    }
  }
  const expected = [...output].filter(([path]) => isGenerated(path));
  assert(expected.length, "Nitrogen generated no bindings from the packed specs");
  for (const [path, contents] of output) {
    if (!isGenerated(path)) {
      assert(bytes.has(path), `File created by generator outside ${generated}: ${path}`);
      continue;
    }
    assert(bytes.has(path), `Missing bindings: ${path}. Run the package build first.`);
    assert(
      bytes.get(path).equals(contents),
      `Stale bindings: ${path}. Run the package build first.`,
    );
  }
}

function listFiles(root, dir = "") {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(root, path) : [path];
  });
}

/**
 * Runs the package's own Nitrogen on the packed files (everything but `nitrogen/generated`, as raw
 * bytes) in a scratch copy that borrows the package's `node_modules`, and returns every file in
 * that copy afterwards as raw bytes: the inputs as Nitrogen left them plus what it generated.
 * Paths are archive-relative; callers only pass entries that `checkArchivePath` accepted.
 */
export function generateBindings(packageDir, files) {
  const dir = mkdtempSync(join(tmpdir(), "nitro-generate-"));
  try {
    for (const [path, contents] of files) {
      if (isGenerated(path)) continue;
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), contents);
    }
    symlinkSync(join(packageDir, "node_modules"), join(dir, "node_modules"), "dir");
    const nitrogen = join(packageDir, "node_modules", ".bin", "nitrogen");
    execFileSync(nitrogen, [".", "--out", generated, "--log-level", "error"], {
      cwd: dir,
      stdio: ["ignore", "ignore", "inherit"],
    });
    return new Map(
      listFiles(dir)
        .filter((path) => path !== "node_modules")
        .map((path) => [path, readFileSync(join(dir, path))]),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Checks the size and hashes against an optional `npm pack --json` report, then every entry.
 * `checkFile(path, text)` validates each entry and `checkManifest(pkg)` the packed package.json.
 * `generate(files)` gets the packed files outside `nitrogen/generated` as raw bytes and returns
 * every file after Nitrogen ran on them, by path (usually `generateBindings`); the archive must
 * match it byte for byte.
 */
export function checkArchive(tarball, report, { entriesSync, checkFile, checkManifest, generate }) {
  assert.equal(typeof generate, "function", "Missing generate: bindings cannot be verified");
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
  const bytes = new Map();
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
    // Raw bytes for the generator comparison; `entry.text()` would drop a leading BOM.
    const raw = Buffer.from(entry.bytes());
    const contents = raw.toString("utf8");
    checkFile(path, contents);
    texts.set(path, contents);
    bytes.set(path, raw);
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
  checkGenerated(bytes, generate);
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
 * CLI entry point: `pack-check [tarball report]`. The owner's local release passes the archive
 * it will publish and its `npm pack --json` report. Without arguments, `pnpm pack:check` packs a
 * disposable archive of `cwd`.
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
