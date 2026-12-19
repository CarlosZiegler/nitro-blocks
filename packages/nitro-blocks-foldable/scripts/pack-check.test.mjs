import assert from "node:assert/strict";
import { test } from "node:test";
import { createSync, WriteEntry } from "tar";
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
// Listed by hand so the test does not derive its expectations from the checker.
const generated = [
  "shared/javascript/WindowLayout.cjs",
  "shared/javascript/WindowLayout.d.cts",
  "apple/swift/HybridWindowLayoutSpec.swift",
  "apple/swift/HybridWindowLayoutSpec_cxx.swift",
  "apple/c++/HybridWindowLayoutSpecSwift.cpp",
  "apple/NitroFoldableAutolinking.mm",
  "apple/NitroFoldableAutolinking.cpp",
  "apple/NitroFoldable-Swift-Cxx-Bridge.cpp",
  "android/kotlin/com/margelo/nitro/foldable/HybridWindowLayoutSpec.kt",
  "android/c++/JHybridWindowLayoutSpec.cpp",
  "android/NitroFoldable+autolinking.cmake",
  "android/NitroFoldable+autolinking.gradle",
  "android/NitroFoldableOnLoad.cpp",
].map((path) => `nitrogen/generated/${path}`);

function bindings({ without, classes = hybridClasses } = {}) {
  return [
    file("nitro.json", JSON.stringify(nitro)),
    file("nitrogen/generated/hybrid-classes.json", JSON.stringify(classes)),
    ...generated.map((path) => file(path)),
  ].filter((entry) => entry.path !== `package/${without}`);
}

function sources() {
  return Object.values(pkg.exports).map((path) =>
    file(
      path.slice(2),
      path === "./src/index.ts" ? 'export * from "#nitro/WindowLayout";' : "export {};",
    ),
  );
}

test("inspect the packed manifest, exports and bindings independently of the checkout", () => {
  checkPack(archive(pkg, ...sources(), ...bindings()));
  assert.throws(
    () => checkPack(archive({ ...pkg, version: "9.9.9" }, ...sources(), ...bindings())),
    /version/,
  );
  assert.throws(() => checkPack(archive(pkg, ...bindings())), /Missing export/);
  assert.throws(() => checkPack(archive(pkg, ...sources())), /Missing bindings/);
  assert.throws(
    () => checkPack(archive(pkg, ...sources(), ...bindings(), file("test/x.ts"))),
    /Forbidden/,
  );
  const scripts = { ...pkg.scripts, postinstall: "unexpected" };
  assert.throws(
    () => checkPack(archive({ ...pkg, scripts }, ...sources(), ...bindings())),
    /lifecycle/,
  );
});

test("fail when a runtime module, declaration or native binding is missing", () => {
  for (const path of [...generated, "nitro.json", "nitrogen/generated/hybrid-classes.json"]) {
    assert.throws(
      () => checkPack(archive(pkg, ...sources(), ...bindings({ without: path }))),
      /Missing bindings/,
      path,
    );
  }
  // An empty class list cannot stand in for the generated module.
  assert.throws(
    () => checkPack(archive(pkg, ...sources(), ...bindings({ classes: { classes: {} } }))),
    /lists no classes/,
  );
  // Every #nitro/* import in src needs its module and declarations, listed class or not.
  const extra = file("src/extra.ts", 'export * from "#nitro/Other";');
  assert.throws(
    () => checkPack(archive(pkg, ...sources(), ...bindings(), extra)),
    /Missing bindings: nitrogen\/generated\/shared\/javascript\/Other\.cjs/,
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
      () => checkPack(archive(pkg, ...sources(), ...bindings(), file(path))),
      /Build output/,
      path,
    );
  }
  checkFile("android/build.gradle", "");
});
