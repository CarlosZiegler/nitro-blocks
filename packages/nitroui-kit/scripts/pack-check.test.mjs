import assert from "node:assert/strict";
import { test } from "node:test";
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
  ]) {
    assert.throws(
      () => checkManifest({ ...pkg, scripts: { ...pkg.scripts, [hook]: "" } }),
      /lifecycle/,
    );
  }
  assert.deepEqual(pkg.repository, {
    type: "git",
    url: "git+https://github.com/CarlosZiegler/nitro-ui-sdk.git",
    directory: "packages/nitroui-kit",
  });
});

test("only distribution paths pass, including the public testing entry point", () => {
  checkFile("src/testing/index.ts", () => "export {};");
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
    assert.throws(() => checkFile(path, () => ""), /Forbidden filename|Outside allowlist/, path);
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
    assert.throws(() => checkFile("src/index.ts", () => value), /denied content/, value);
  }
});

test("the compressed size is bounded and exported files must be shipped", () => {
  const pack = { id: `${pkg.name}@${pkg.version}`, files: [] };
  assert.throws(() => checkPack({ ...pack, size: 2 ** 21 + 1 }, pkg), /tarball size/);
  assert.throws(() => checkPack({ ...pack, size: 1 }, pkg), /Missing export/);
});
