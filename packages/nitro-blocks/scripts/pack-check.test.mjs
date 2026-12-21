import assert from "node:assert/strict";
import { test } from "node:test";
import { createSync, WriteEntry } from "tar";
import pkg from "../package.json" with { type: "json" };
import { checkFile, checkManifest, checkPack } from "./pack-check.mjs";

test("the public manifest has no install hooks", () => {
  checkManifest(pkg);
  for (const hook of [
    "install",
    "preinstall",
    "postinstall",
    "preprepare",
    "prepare",
    "postprepare",
    "dependencies",
    "prepublishOnly",
    "preuninstall",
    "uninstall",
    "postuninstall",
    "prepublish",
    "postpack",
    "publish",
    "postpublish",
    "custom",
  ]) {
    assert.throws(
      () => checkManifest({ ...pkg, scripts: { ...pkg.scripts, [hook]: "" } }),
      /lifecycle/,
    );
  }
  assert.throws(() => checkManifest({ ...pkg, scripts: { ...pkg.scripts, build: "other" } }));
});

test("reject executables, runtime dependencies and changes to peers or publish settings", () => {
  for (const key of [
    "bin",
    "directories",
    "dependencies",
    "optionalDependencies",
    "bundledDependencies",
    "bundleDependencies",
  ]) {
    assert.throws(() => checkManifest({ ...pkg, [key]: {} }), /Forbidden manifest field/);
  }
  for (const key of ["peerDependencies", "peerDependenciesMeta", "repository"]) {
    assert.throws(() => checkManifest({ ...pkg, [key]: { ...pkg[key], extra: "unexpected" } }));
  }
  assert.throws(() => checkManifest({ ...pkg, publishConfig: { access: "public", provenance: true } }));
});

test("only distribution paths pass, including the public testing entry point", () => {
  checkFile("src/testing/index.ts", "export {};");
  for (const path of [
    "scripts/debug.ts",
    "src/../other.ts",
    "ios/secret.txt",
    ".npmrc",
    "src/.env.local",
    "src/.env.ts",
    "src/private.key",
    "src/server.crt",
    "src/cert.pem",
    "src/id_rsa",
    "src/__tests__/one.ts",
    "src/demo.test.ts",
    "src/test/data.ts",
    "src/x.spec.tsx",
    "src/fixtures/a.ts",
    "src/__fixtures__/data.ts",
    "src/out.js.map",
  ]) {
    assert.throws(() => checkFile(path, ""), /Forbidden filename|Outside allowlist/, path);
  }
});

test("deny local paths, private hosts, key material and inline source maps", () => {
  for (const value of [
    "/Users/owner/work",
    "/home/user/repo",
    '"/custom/checkout"',
    "C:\\work\\kit",
    "file:///tmp/dev",
    String.raw`\/Users\/owner`,
    "ssh://dev.internal",
    "https://builder.local/",
    "localhost:8080",
    "http://192.168.1.1",
    "10.0.2.2",
    "-----BEGIN RSA PRIVATE KEY-----",
    "//# sourceMappingURL=data:application/json;base64,e30=",
  ]) {
    assert.throws(() => checkFile("src/index.ts", value), /denied content/, value);
  }
});

test("only the kit skill can show the simulator URL placeholder", () => {
  const skill = "skills/nitro-blocks/SKILL.md";
  const example = "`NITRO_DEV_SERVER_URL=http://localhost:<port>`";
  checkFile(skill, example);
  assert.throws(() => checkFile("src/index.ts", example), /denied content/);
  assert.throws(() => checkFile(skill, example.replace("<port>", "8099")), /denied content/);
  assert.throws(() => checkFile(skill, example + " http://localhost:8099"), /denied content/);
});

function file(path, body = "") {
  return new WriteEntry({ path: `package/${path}` }, body);
}

function archive(manifest, ...entries) {
  const files = [file("package.json", JSON.stringify(manifest)), ...entries];
  return Buffer.concat([...createSync({ gzip: true }, files)]);
}

// Compares the bindings with the fixture's own `fixtureOutput` instead of running Nitrogen,
// which leaves the packed specs as they are.
const check = (tarball, report) =>
  checkPack(tarball, report, (specs) => new Map([...specs, ...fixtureOutput]));

test("inspect the packed manifest and contents independently of the checkout", () => {
  const scripts = { ...pkg.scripts, postinstall: "unexpected" };
  assert.throws(() => check(archive({ ...pkg, scripts })), /lifecycle/);
  assert.throws(
    () => check(archive({ ...pkg, directories: { bin: "src" } })),
    /Forbidden manifest field: directories/,
  );
  assert.throws(() => check(archive({ ...pkg, version: "9.9.9" })), /package version/);
  assert.throws(() => check(archive(pkg, file("src/index.ts", "localhost"))), /denied content/);
  assert.throws(() => check(archive(pkg, file("src/demo.test.ts"))), /Forbidden filename/);
  assert.throws(() => check(archive(pkg, file("scripts/x.ts"))), /Outside allowlist/);
  assert.throws(() => check(archive(pkg, file("package.json"))), /Duplicate path/);
  assert.throws(
    () => check(archive(pkg, file("src/Example.ts"), file("src/example.ts"))),
    /Duplicate path/,
  );
  const link = new WriteEntry({
    path: "package/src/index.ts",
    type: "SymbolicLink",
    linkpath: "a",
  });
  assert.throws(() => check(archive(pkg, link)), /Unexpected entry type/);
});

// A minimal set of generated bindings for one Swift/Kotlin class and one C++ class, listed by hand.
const nitro = {
  apple: { moduleName: "KitControls" },
  android: { namespace: ["uikit"], cxxLibName: "KitControls" },
};
const hybridClasses = {
  version: 2,
  classes: {
    Haptics: { android: { language: "kotlin" }, apple: { language: "swift" } },
    ChartSamplesStore: { android: { language: "c++" }, apple: { language: "c++" } },
  },
};
const generated = [
  "shared/javascript/Haptics.cjs",
  "shared/javascript/Haptics.d.cts",
  "apple/swift/HybridHapticsSpec.swift",
  "apple/swift/HybridHapticsSpec_cxx.swift",
  "apple/c++/HybridHapticsSpecSwift.cpp",
  "apple/c++/include/KitControls/private/HybridHapticsSpecSwift.hpp",
  "android/kotlin/com/margelo/nitro/uikit/HybridHapticsSpec.kt",
  "android/c++/JHybridHapticsSpec.cpp",
  "android/c++/include/KitControls/private/JHybridHapticsSpec.hpp",
  "shared/javascript/ChartSamplesStore.cjs",
  "shared/javascript/ChartSamplesStore.d.cts",
  "shared/c++/HybridChartSamplesStoreSpec.cpp",
  "shared/c++/include/KitControls/HybridChartSamplesStoreSpec.hpp",
  "apple/KitControlsAutolinking.mm",
  "apple/KitControlsAutolinking.cpp",
  "apple/KitControls-Swift-Cxx-Bridge.cpp",
  "android/KitControls+autolinking.cmake",
  "android/KitControls+autolinking.gradle",
  "android/KitControlsOnLoad.cpp",
].map((path) => `nitrogen/generated/${path}`);

const cmake = `target_include_directories(KitControls PRIVATE
  "\${CMAKE_CURRENT_LIST_DIR}/../shared/c++/include"
  "\${CMAKE_CURRENT_LIST_DIR}/c++/include"
)
target_sources(KitControls PRIVATE
  "\${CMAKE_CURRENT_LIST_DIR}/KitControlsOnLoad.cpp"
  "\${CMAKE_CURRENT_LIST_DIR}/../android/c++/JHybridHapticsSpec.cpp"
  "\${CMAKE_CURRENT_LIST_DIR}/../shared/c++/HybridChartSamplesStoreSpec.cpp"
)`;
const body = (path) => (path.endsWith(".cmake") ? cmake : "");

function bindings(without) {
  return [
    file("nitro.json", JSON.stringify(nitro)),
    file("nitrogen/generated/hybrid-classes.json", JSON.stringify(hybridClasses)),
    ...generated.map((path) => file(path, body(path))),
  ].filter((entry) => entry.path !== `package/${without}`);
}

// What Nitrogen would generate for the fixture, so these tests need no Nitrogen run.
const fixtureOutput = new Map([
  ["nitrogen/generated/hybrid-classes.json", Buffer.from(JSON.stringify(hybridClasses))],
  ...generated.map((path) => [path, Buffer.from(body(path))]),
]);

test("bound the actual compressed size and require exports and generated bindings", () => {
  assert.throws(() => check(Buffer.alloc(2 ** 21 + 1)), /tarball size/);
  assert.throws(() => check(archive(pkg)), /Missing export/);
  const paths = new Set(Object.values(pkg.exports).map((path) => path.slice(2)));
  const exports = [...paths].filter((path) => !path.includes("*") && path !== "package.json");
  const files = exports.map((path) => file(path));
  assert.throws(() => check(archive(pkg, ...files)), /Missing bindings/);
  for (const path of generated) {
    assert.throws(() => check(archive(pkg, ...files, ...bindings(path))), /Missing bindings/);
  }
  assert.throws(
    () => check(archive(pkg, ...files, ...bindings(), file("ios/build/x.swift"))),
    /Build output/,
  );
  const packed = archive(pkg, ...files, ...bindings());
  const { size, shasum, integrity } = check(packed);
  assert.equal(size, packed.length);
  assert.match(shasum, /^[0-9a-f]{40}$/);
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  for (const field of ["size", "shasum", "integrity"]) {
    const report = [{ size, shasum, integrity, [field]: "changed" }];
    assert.throws(() => check(packed, report), new RegExp(`${field} mismatch`));
  }
});
