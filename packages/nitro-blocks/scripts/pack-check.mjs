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

const kit = join(import.meta.dirname, "..");

// Independent of package.json so broadening "files" cannot silently broaden this check.
const allowed = [
  /^(?:package\.json|README\.md|LICENSE|LICENSE\.nitro-ui-glass|INSTALL\.md|CONTRIBUTING\.md|TOKENS\.md|llms\.txt|tsconfig\.json|nitro\.json|Package\.swift)$/,
  /^src\/.+\.(?:tsx?|md|svg|liveline)$/,
  /^skills\/nitro-blocks\/.+\.md$/,
  /^ios\/.+\.swift$/,
  /^cpp\/.+\.(?:cpp|hpp|h)$/,
  /^android\/(?:src\/main\/.+\.kt|jni\/.+\.cpp|nitro-ui\.cmake)$/,
  /^nitrogen\/generated\/(?:\.gitattributes|hybrid-classes\.json|(?:android|apple|shared)\/.+\.(?:cpp|hpp|h|mm|swift|modulemap|cmake|gradle|kt|cjs|d\.cts))$/,
];

export function checkManifest(pkg) {
  assert.equal(pkg.name, "nitro-blocks");
  assert.equal(pkg.private, false);
  // Releases are published locally by the owner, so npm cannot produce OIDC provenance.
  assert.deepEqual(pkg.publishConfig, { access: "public" });
  assert(pkg.files?.length, "Missing files allowlist");
  const scripts = [
    "build",
    "typecheck",
    "test",
    "skill:reference",
    "skill:snippets",
    "prepack",
    "pack:check",
  ];
  assert.deepEqual(
    Object.keys(pkg.scripts ?? {}).sort(),
    scripts.sort(),
    "Unexpected lifecycle or script name",
  );
  assert.deepEqual(pkg.scripts, expected.scripts, "Unexpected script command");
  for (const key of [
    "bin",
    "directories",
    "dependencies",
    "optionalDependencies",
    "bundledDependencies",
    "bundleDependencies",
  ]) {
    assert(!Object.hasOwn(pkg, key), `Forbidden manifest field: ${key}`);
  }
  assert.deepEqual(pkg.peerDependencies, expected.peerDependencies, "Unexpected peerDependencies");
  assert.deepEqual(pkg.peerDependenciesMeta, {
    "nitro-blocks-foldable": { optional: true },
    "react-native": { optional: true },
  });
  assert.deepEqual(pkg.repository, {
    type: "git",
    url: "git+https://github.com/CarlosZiegler/nitro-blocks.git",
    directory: "packages/nitro-blocks",
  });
  assert.equal(pkg.scripts.prepack, "nitrogen . --out nitrogen/generated");
}

export function checkFile(path, text) {
  // The simulator guide documents a placeholder. Concrete local URLs still fail the check.
  if (path === "skills/nitro-blocks/SKILL.md") {
    text = text.replace("`NITRO_DEV_SERVER_URL=http://localhost:<port>`", "`NITRO_DEV_SERVER_URL`");
  }
  checkArchivePath(path, text, allowed);
}

/** `generate` defaults to running this package's Nitrogen on the packed specs. */
export function checkPack(tarball, report, generate = (texts) => generateBindings(kit, texts)) {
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

if (import.meta.main) runPackCheck(kit, checkPack);
