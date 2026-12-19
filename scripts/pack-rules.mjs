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

/** Rejects unsafe names, paths outside `allowed` and local or secret content. */
export function checkArchivePath(path, text, allowed) {
  assert(!forbiddenName.test(path), `Forbidden filename: ${path}`);
  assert(
    !/(?:^|\/)\.{1,2}(?:\/|$)|[\\\x00-\x1f]/.test(path) && allowed.some((rule) => rule.test(path)),
    `Outside allowlist: ${path}`,
  );
  const contents = text.replaceAll("\\/", "/");
  assert(!denied.some((rule) => rule.test(contents)), `Local path or denied content in ${path}`);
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
    }
    files.set(path, entry.size);
    unpackedSize += entry.size;
  }
  assert(pkg, "Missing package.json");
  for (const entry of Object.values(pkg.exports ?? {})) {
    if (!entry.includes("*")) assert(files.has(entry.slice(2)), `Missing export: ${entry}`);
  }
  assert(
    files.has("nitrogen/generated/hybrid-classes.json"),
    "Missing bindings. Run the package build first.",
  );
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
