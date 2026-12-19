import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createSync, WriteEntry } from "tar";
import { generateBindings } from "../../../scripts/pack-rules.mjs";
import pkg from "../package.json" with { type: "json" };
import { checkFile, checkManifest, checkPack } from "./pack-check.mjs";

test("the public manifest has no install hooks or extra scripts", () => {
  checkManifest(pkg);
  for (const hook of [
    "install",
    "preinstall",
    "postinstall",
    "prepare",
    "prepublishOnly",
    "postpack",
  ]) {
    assert.throws(
      () => checkManifest({ ...pkg, scripts: { ...pkg.scripts, [hook]: "" } }),
      /lifecycle/,
    );
  }
  assert.throws(() => checkManifest({ ...pkg, scripts: { ...pkg.scripts, build: "other" } }));
});

test("reject executables, new dependencies and changes to the native wiring", () => {
  for (const key of ["bin", "directories", "optionalDependencies", "bundleDependencies"]) {
    assert.throws(() => checkManifest({ ...pkg, [key]: {} }), /Forbidden manifest field/);
  }
  for (const key of ["dependencies", "peerDependencies", "imports", "nitroUI", "repository"]) {
    assert.throws(() => checkManifest({ ...pkg, [key]: { ...pkg[key], extra: "unexpected" } }));
  }
  assert.throws(() => checkManifest({ ...pkg, private: true }));
  assert.throws(() => checkManifest({ ...pkg, publishConfig: { access: "public" } }));
});

test("only the module's sources, native code and bindings pass", () => {
  for (const path of [
    "src/index.ts",
    "src/WindowLayout.nitro.ts",
    "ios/WindowMonitor.swift",
    "android/build.gradle",
    "android/src/main/java/com/margelo/nitro/foldable/MonitorCore.kt",
    "nitrogen/generated/shared/javascript/WindowLayout.cjs",
  ]) {
    checkFile(path, "export {};");
  }
  for (const path of [
    "tsconfig.json",
    "scripts/pack-check.mjs",
    "test/layout.test.ts",
    "test/android/MonitorCoreTest.kt",
    "src/../other.ts",
    "src/layout.test.ts",
    ".npmrc",
    "src/.env.ts",
    "src/out.js.map",
  ]) {
    assert.throws(() => checkFile(path, ""), /Forbidden filename|Outside allowlist/, path);
  }
  for (const value of ["/Users/owner/work", "localhost:8080", "-----BEGIN RSA PRIVATE KEY-----"]) {
    assert.throws(() => checkFile("src/index.ts", value), /denied content/, value);
  }
});

function file(path, body = "") {
  return new WriteEntry({ path: `package/${path}` }, body);
}

function archive(manifest, ...entries) {
  const files = [file("package.json", JSON.stringify(manifest)), ...entries];
  return Buffer.concat([...createSync({ gzip: true }, files)]);
}

const nitro = {
  apple: { moduleName: "NitroFoldable" },
  android: { namespace: ["foldable"], cxxLibName: "NitroFoldable" },
};
const hybridClasses = {
  version: 2,
  classes: { WindowLayout: { android: { language: "kotlin" }, apple: { language: "swift" } } },
};
const cmake = `target_include_directories(NitroFoldable PRIVATE
  "\${CMAKE_CURRENT_LIST_DIR}/c++/include"
)
target_sources(NitroFoldable PRIVATE
  "\${CMAKE_CURRENT_LIST_DIR}/NitroFoldableOnLoad.cpp"
  "\${CMAKE_CURRENT_LIST_DIR}/../android/c++/JHybridWindowLayoutSpec.cpp"
)`;
// Listed by hand so the test does not derive its expectations from the checker.
const generated = [
  "shared/javascript/WindowLayout.cjs",
  "shared/javascript/WindowLayout.d.cts",
  "apple/swift/HybridWindowLayoutSpec.swift",
  "apple/swift/HybridWindowLayoutSpec_cxx.swift",
  "apple/c++/HybridWindowLayoutSpecSwift.cpp",
  "apple/c++/include/NitroFoldable/private/HybridWindowLayoutSpecSwift.hpp",
  "apple/NitroFoldableAutolinking.mm",
  "apple/NitroFoldableAutolinking.cpp",
  "apple/NitroFoldable-Swift-Cxx-Bridge.cpp",
  "android/kotlin/com/margelo/nitro/foldable/HybridWindowLayoutSpec.kt",
  "android/c++/JHybridWindowLayoutSpec.cpp",
  "android/c++/include/NitroFoldable/private/JHybridWindowLayoutSpec.hpp",
  "android/NitroFoldable+autolinking.cmake",
  "android/NitroFoldable+autolinking.gradle",
  "android/NitroFoldableOnLoad.cpp",
].map((path) => `nitrogen/generated/${path}`);

const body = (path) => (path.endsWith(".cmake") ? cmake : "");

function bindings({ without, classes = hybridClasses } = {}) {
  return [
    file("nitro.json", JSON.stringify(nitro)),
    file("nitrogen/generated/hybrid-classes.json", JSON.stringify(classes)),
    ...generated.map((path) => file(path, body(path))),
  ].filter((entry) => entry.path !== `package/${without}`);
}

// What Nitrogen would generate for the fixture, so these tests need no Nitrogen run.
const fixtureOutput = new Map([
  ["nitrogen/generated/hybrid-classes.json", JSON.stringify(hybridClasses)],
  ...generated.map((path) => [path, body(path)]),
]);
const check = (tarball, report) => checkPack(tarball, report, () => fixtureOutput);

function sources() {
  return Object.values(pkg.exports).map((path) =>
    file(
      path.slice(2),
      path === "./src/index.ts" ? 'export * from "#nitro/WindowLayout";' : "export {};",
    ),
  );
}

test("inspect the packed manifest, exports and bindings independently of the checkout", () => {
  check(archive(pkg, ...sources(), ...bindings()));
  assert.throws(
    () => check(archive({ ...pkg, version: "9.9.9" }, ...sources(), ...bindings())),
    /version/,
  );
  assert.throws(() => check(archive(pkg, ...bindings())), /Missing export/);
  assert.throws(() => check(archive(pkg, ...sources())), /Missing bindings/);
  assert.throws(
    () => check(archive(pkg, ...sources(), ...bindings(), file("test/x.ts"))),
    /Forbidden/,
  );
  const scripts = { ...pkg.scripts, postinstall: "unexpected" };
  assert.throws(
    () => check(archive({ ...pkg, scripts }, ...sources(), ...bindings())),
    /lifecycle/,
  );
});

test("fail when a runtime module, declaration or native binding is missing", () => {
  for (const path of [...generated, "nitro.json", "nitrogen/generated/hybrid-classes.json"]) {
    assert.throws(
      () => check(archive(pkg, ...sources(), ...bindings({ without: path }))),
      /Missing bindings/,
      path,
    );
  }
  // An empty class list cannot stand in for the generated module.
  assert.throws(
    () => check(archive(pkg, ...sources(), ...bindings({ classes: { classes: {} } }))),
    /lists no classes/,
  );
  // Every #nitro/* import in src needs its module and declarations, listed class or not.
  const extra = file("src/extra.ts", 'export * from "#nitro/Other";');
  assert.throws(
    () => check(archive(pkg, ...sources(), ...bindings(), extra)),
    /Missing bindings: nitrogen\/generated\/shared\/javascript\/Other\.cjs/,
  );
});

test("the build output must match what Nitrogen generates from the packed specs", () => {
  const stale = file(generated[0], "stale");
  assert.throws(
    () => check(archive(pkg, ...sources(), ...bindings({ without: generated[0] }), stale)),
    /Stale bindings: nitrogen\/generated\/shared\/javascript\/WindowLayout\.cjs/,
  );
  const extra = file("nitrogen/generated/shared/c++/Extra.cpp");
  assert.throws(
    () => check(archive(pkg, ...sources(), ...bindings(), extra)),
    /Unexpected generated file: nitrogen\/generated\/shared\/c\+\+\/Extra\.cpp/,
  );
  const missing = new Map([...fixtureOutput, ["nitrogen/generated/apple/swift/Extra.swift", ""]]);
  assert.throws(
    () => checkPack(archive(pkg, ...sources(), ...bindings()), undefined, () => missing),
    /Missing bindings: nitrogen\/generated\/apple\/swift\/Extra\.swift/,
  );
  const extraSource = `${cmake.slice(0, -1)}  "\${CMAKE_CURRENT_LIST_DIR}/c++/JExtra.cpp"\n)`;
  const cmakePath = "nitrogen/generated/android/NitroFoldable+autolinking.cmake";
  assert.throws(
    () =>
      check(
        archive(
          pkg,
          ...sources(),
          ...bindings({ without: cmakePath }),
          file(cmakePath, extraSource),
        ),
      ),
    /Missing bindings: nitrogen\/generated\/android\/c\+\+\/JExtra\.cpp \(listed in/,
  );
});

const root = join(import.meta.dirname, "..");

/** The files `npm pack` would publish from the checkout, without the generated bindings. */
function packedSources() {
  const [{ files }] = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
  return new Map(
    files
      .map(({ path }) => path)
      .filter((path) => !path.startsWith("nitrogen/generated/"))
      .map((path) => [path, readFileSync(join(root, path), "utf8")]),
  );
}

test("a real archive passes only with every file Nitrogen generates from its specs", () => {
  const texts = packedSources();
  const output = generateBindings(root, texts);
  const real = (without, replace) =>
    Buffer.concat([
      ...createSync(
        { gzip: true },
        [...texts, ...output]
          .filter(([path]) => path !== without)
          .map(([path, text]) => file(path, path === replace ? `${text}\n// stale` : text)),
      ),
    ]);
  // The default runs Nitrogen again on the packed specs.
  assert.equal(checkPack(real()).files.size, texts.size + output.size);
  // Native compilation inputs the earlier rules let through, and ones only Nitrogen's output names.
  const removed = [
    "shared/c++/NitroFoldableCxxModule.cpp",
    "android/c++/JNativeWindowState.cpp",
    "android/c++/include/NitroFoldable/private/JHybridWindowLayoutSpec.hpp",
    "apple/c++/include/NitroFoldable/private/HybridWindowLayoutSpecSwift.hpp",
    "apple/swift/NativeWindowState.swift",
    "apple/c++/LayoutRect-Swift.cpp",
    "android/kotlin/com/margelo/nitro/foldable/FoldState.kt",
    ".gitattributes",
  ].map((path) => `nitrogen/generated/${path}`);
  for (const path of removed) {
    assert(output.has(path), `Nitrogen no longer generates ${path}`);
    assert.throws(() => checkPack(real(path), undefined, () => output), /Missing bindings/, path);
  }
  assert.throws(
    () => checkPack(real(undefined, removed[0]), undefined, () => output),
    /Stale bindings: nitrogen\/generated\/shared\/c\+\+\/NitroFoldableCxxModule\.cpp/,
  );
});

test("reject build output nested inside allowed directories", () => {
  for (const path of [
    "ios/build/GeneratedAssetSymbols.swift",
    "ios/.build/debug/DerivedSources/resource_bundle_accessor.swift",
    "src/dist/types.d.ts",
    "ios/DerivedData/Build/Intermediates.noindex/x.swift",
    "android/src/main/build/generated/x.kt",
    "android/src/main/.cxx/x.kt",
    "src/out/index.ts",
    "nitrogen/generated/apple/.swiftpm/x.swift",
  ]) {
    assert.throws(() => checkFile(path, ""), /Build output/, path);
    assert.throws(
      () => check(archive(pkg, ...sources(), ...bindings(), file(path))),
      /Build output/,
      path,
    );
  }
  checkFile("android/build.gradle", "");
});
