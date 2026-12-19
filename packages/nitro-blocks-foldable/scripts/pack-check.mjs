import assert from "node:assert/strict";
import { join } from "node:path";
import { entriesSync } from "tar";
import {
  checkArchive,
  checkArchivePath,
  generateBindings,
  runPackCheck,
} from "../../../scripts/pack-rules.mjs";
import expected from "../package.json" with { type: "json" };

const foldable = join(import.meta.dirname, "..");

// Independent of package.json so broadening "files" cannot silently broaden this check.
const allowed = [
  /^(?:package\.json|README\.md|LICENSE|nitro\.json|Package\.swift|android\/build\.gradle)$/,
  /^src\/.+\.ts$/,
  /^ios\/.+\.swift$/,
  /^android\/src\/main\/.+\.kt$/,
  /^nitrogen\/generated\/(?:\.gitattributes|hybrid-classes\.json|(?:android|apple|shared)\/.+\.(?:cpp|hpp|h|mm|swift|modulemap|cmake|gradle|kt|cjs|d\.cts))$/,
];

export function checkManifest(pkg) {
  assert.equal(pkg.name, "nitro-blocks-foldable");
  assert.equal(pkg.private, false);
  // Releases are published locally by the owner, so npm cannot produce OIDC provenance.
  assert.deepEqual(pkg.publishConfig, { access: "public" });
  assert(pkg.files?.length, "Missing files allowlist");
  const scripts = ["build", "typecheck", "test", "prepack", "pack:check"];
  assert.deepEqual(
    Object.keys(pkg.scripts ?? {}).sort(),
    scripts.sort(),
    "Unexpected lifecycle or script name",
  );
  assert.deepEqual(pkg.scripts, expected.scripts, "Unexpected script command");
  for (const key of [
    "bin",
    "directories",
    "optionalDependencies",
    "bundledDependencies",
    "bundleDependencies",
  ]) {
    assert(!Object.hasOwn(pkg, key), `Forbidden manifest field: ${key}`);
  }
  // The native module needs the exact Nitro runtime that NitroUI 0.6.1 expects, and nothing else.
  assert.deepEqual(pkg.dependencies, expected.dependencies, "Unexpected dependencies");
  assert.deepEqual(Object.keys(pkg.dependencies), ["nitro-core"], "Unexpected dependencies");
  assert.deepEqual(pkg.peerDependencies, expected.peerDependencies, "Unexpected peerDependencies");
  assert.deepEqual(pkg.imports, expected.imports, "Unexpected imports");
  assert.deepEqual(pkg.nitroUI, expected.nitroUI, "Unexpected nitroUI entry");
  assert.deepEqual(pkg.repository, {
    type: "git",
    url: "git+https://github.com/CarlosZiegler/nitro-blocks.git",
    directory: "packages/nitro-blocks-foldable",
  });
  assert.equal(pkg.scripts.prepack, "nitrogen . --out nitrogen/generated");
}

export function checkFile(path, text) {
  checkArchivePath(path, text, allowed);
}

/** `generate` defaults to running this package's Nitrogen on the packed specs. */
export function checkPack(
  tarball,
  report,
  generate = (texts) => generateBindings(foldable, texts),
) {
  return checkArchive(tarball, report, {
    entriesSync,
    checkFile,
    generate,
    checkManifest(pkg) {
      checkManifest(pkg);
      assert.equal(pkg.version, expected.version, "Unexpected package version");
      assert.deepEqual(pkg.exports, expected.exports, "Unexpected package exports");
    },
  });
}

if (import.meta.main) runPackCheck(foldable, checkPack);
