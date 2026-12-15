import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { entriesSync } from "tar";
import expected from "../package.json" with { type: "json" };

const kit = join(import.meta.dirname, "..");
const budget = 2 * 1024 * 1024;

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

const forbiddenName =
  /(?:^|[\/._-])(?:__)?(?:tests?|specs?|fixtures?|mocks?|snapshots?|env|npmrc|keys?|certs?|certificates?|pem|crt|cer|der|p12|pfx|jks|keystore|pub|map|id_rsa|id_ed25519)(?:__)?(?:[\/._-]|$)/i;
const denied = [
  /\/(?:Users|home|root|tmp|private\/var|Volumes|var\/folders|opt|workspace|builds|mnt)\//i,
  /(?:^|[\s"'\x60(=:])\/(?!docs\/)[a-z_][\w.-]*(?:\/[\w.-]+|(?=["\x27\x60\s)]|$))/im,
  /\b[a-z]:[\\/]|file:\/\/[^"'\s)]|\\\\[\w.-]+\\|~\//i,
  /\blocalhost\b|\b[\w-]+\.(?:internal|lan|corp)\b|\b[\w.-]+\.local(?=[:/\s"'\x60]|$)/i,
  /\b(?:(?:127|10)\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b|\[::1\]/,
  /-----BEGIN [^-]*(?:PRIVATE KEY|CERTIFICATE)-----|sourceMappingURL\s*=/i,
];

export function checkManifest(pkg) {
  assert.equal(pkg.name, "nitro-blocks");
  assert.equal(pkg.private, false);
  assert.deepEqual(pkg.publishConfig, { access: "public", provenance: true });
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
    url: "git+https://github.com/CarlosZiegler/nitro-ui-sdk.git",
    directory: "packages/nitro-blocks",
  });
  assert.equal(pkg.scripts.prepack, "nitrogen . --out nitrogen/generated");
}

export function checkFile(path, text) {
  assert(!forbiddenName.test(path), `Forbidden filename: ${path}`);
  assert(
    !/(?:^|\/)\.{1,2}(?:\/|$)|[\\\x00-\x1f]/.test(path) && allowed.some((rule) => rule.test(path)),
    `Outside allowlist: ${path}`,
  );
  const contents = text.replaceAll("\\/", "/");
  assert(!denied.some((rule) => rule.test(contents)), `Local path or denied content in ${path}`);
}

export function checkPack(tarball, report) {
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
    if (path === "package.json") {
      pkg = JSON.parse(contents);
      checkManifest(pkg);
      assert.equal(pkg.version, expected.version, "Unexpected package version");
      assert.deepEqual(pkg.exports, expected.exports, "Unexpected package exports");
    }
    files.set(path, entry.size);
    unpackedSize += entry.size;
  }
  assert(pkg, "Missing package.json");
  for (const entry of Object.values(pkg.exports)) {
    if (!entry.includes("*")) assert(files.has(entry.slice(2)), `Missing export: ${entry}`);
  }
  assert(
    files.has("nitrogen/generated/hybrid-classes.json"),
    "Missing bindings. Run the kit build first.",
  );
  return { id: `${pkg.name}@${pkg.version}`, files, size, unpackedSize, shasum, integrity };
}

function verify(file, report) {
  const pack = checkPack(readFileSync(file), report);
  for (const [path, size] of pack.files) console.log(`${size}\t${path}`);
  console.log(
    `${pack.id}: ${pack.files.size} files, ${pack.size}/${budget} bytes packed, ${pack.unpackedSize} unpacked`,
  );
  console.log(`shasum (SHA-1): ${pack.shasum}`);
  console.log(`integrity (SHA-512): ${pack.integrity}`);
}

if (import.meta.main) {
  const [file, report] = process.argv.slice(2);
  if (file) {
    verify(file, report ? JSON.parse(readFileSync(report, "utf8")) : undefined);
  } else {
    // Local checks and PRs build a disposable archive. Release CI supplies its own.
    const dest = mkdtempSync(join(tmpdir(), "nitro-blocks-"));
    try {
      const result = execFileSync(
        "npm",
        ["pack", "--ignore-scripts", "--json", "--pack-destination", dest],
        { cwd: kit, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
      );
      const pack = JSON.parse(result);
      verify(join(dest, pack[0].filename), pack);
    } finally {
      rmSync(dest, { recursive: true, force: true });
    }
  }
}
