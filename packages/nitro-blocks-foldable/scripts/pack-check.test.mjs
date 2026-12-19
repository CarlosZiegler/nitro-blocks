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

test("inspect the packed manifest, exports and bindings independently of the checkout", () => {
  const exports = Object.values(pkg.exports).map((path) => file(path.slice(2)));
  const bindings = file("nitrogen/generated/hybrid-classes.json", "{}");
  checkPack(archive(pkg, ...exports, bindings));
  assert.throws(
    () => checkPack(archive({ ...pkg, version: "9.9.9" }, ...exports, bindings)),
    /version/,
  );
  assert.throws(() => checkPack(archive(pkg, bindings)), /Missing export/);
  assert.throws(() => checkPack(archive(pkg, ...exports)), /Missing bindings/);
  assert.throws(
    () => checkPack(archive(pkg, ...exports, bindings, file("test/x.ts"))),
    /Forbidden/,
  );
  const scripts = { ...pkg.scripts, postinstall: "unexpected" };
  assert.throws(() => checkPack(archive({ ...pkg, scripts }, ...exports, bindings)), /lifecycle/);
});
