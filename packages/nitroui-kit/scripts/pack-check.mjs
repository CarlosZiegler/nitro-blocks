import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const kit = join(import.meta.dirname, "..");
const budget = 2 * 1024 * 1024;

// Independent of package.json so broadening "files" cannot silently broaden this check.
const allowed = [
  /^(?:package\.json|README\.md|LICENSE|LICENSE\.nitro-ui-glass|INSTALL\.md|CONTRIBUTING\.md|TOKENS\.md|llms\.txt|tsconfig\.json|nitro\.json|Package\.swift)$/,
  /^src\/.+\.(?:tsx?|md|svg|liveline)$/,
  /^skills\/nitroui-kit\/.+\.md$/,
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
  assert.equal(pkg.name, "nitroui-kit");
  assert.equal(pkg.private, false);
  assert.deepEqual(pkg.publishConfig, { access: "public", provenance: true });
  assert(pkg.files?.length, "Missing files allowlist");
  for (const hook of [
    "preinstall",
    "install",
    "postinstall",
    "preprepare",
    "prepare",
    "postprepare",
    "dependencies",
    "prepublish",
    "prepublishOnly",
    "postpack",
    "publish",
    "postpublish",
  ]) {
    assert(!Object.hasOwn(pkg.scripts ?? {}, hook), `Forbidden lifecycle script: ${hook}`);
  }
  assert.equal(pkg.scripts.prepack, "nitrogen . --out nitrogen/generated");
}

export function checkFile(path, read) {
  assert(!forbiddenName.test(path), `Forbidden filename: ${path}`);
  assert(
    !/(?:^|\/)\.{1,2}(?:\/|$)|[\\\x00-\x1f]/.test(path) && allowed.some((rule) => rule.test(path)),
    `Outside allowlist: ${path}`,
  );
  const contents = read(path).replaceAll("\\/", "/");
  assert(!denied.some((rule) => rule.test(contents)), `Local path or denied content in ${path}`);
}

export function checkPack(pack, pkg) {
  assert.equal(pack.id, `${pkg.name}@${pkg.version}`);
  assert(
    pack.size > 0 && pack.size <= budget,
    `Invalid tarball size: ${pack.size} bytes (limit ${budget})`,
  );
  const paths = new Set(pack.files.map(({ path }) => path));
  for (const entry of Object.values(pkg.exports)) {
    if (!entry.includes("*")) assert(paths.has(entry.slice(2)), `Missing export: ${entry}`);
  }
  assert(
    paths.has("nitrogen/generated/hybrid-classes.json"),
    "Missing bindings. Run the kit build first.",
  );
  for (const { path } of pack.files) {
    checkFile(path, (file) => readFileSync(join(kit, file), "utf8"));
  }
}

if (import.meta.main) {
  const pkg = JSON.parse(readFileSync(join(kit, "package.json"), "utf8"));
  checkManifest(pkg);
  // CI has already generated the bindings. Disable hooks here and during staging.
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: kit,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    }),
  );
  checkPack(pack, pkg);
  for (const { path, size } of pack.files) console.log(`${size}\t${path}`);
  console.log(
    `${pack.id}: ${pack.files.length} files, ${pack.size}/${budget} bytes packed, ${pack.unpackedSize} unpacked`,
  );
  console.log(pack.integrity);
}
