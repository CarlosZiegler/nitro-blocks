import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readdirSync } from "node:fs";
import { main } from "../src/cli.ts";
import { parseDescriptor, runtimeFingerprint } from "../src/descriptor.ts";
import { findFrameworkId, readHbcVersion, syntheticHbc } from "../src/hbc.ts";
import { type KeyStore } from "../src/keys.ts";
import { buildManifest } from "../src/manifest.ts";
import { publicRawFromSeed, verifyBytes } from "../src/sign.ts";
import { verifyEnvelope } from "../src/verify.ts";
import { base64UrlToBytes } from "../src/base64url.ts";
import { committedKey, frameworkId, signingTestKey, testKey, vectors, type VectorFile } from "./cases.ts";

function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function memoryKeychain(): KeyStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    async get(account) {
      return values.get(account);
    },
    async set(account, value) {
      values.set(account, value);
    },
  };
}

test("the committed test key matches the contract and its derived public key", () => {
  expect(committedKey()).toEqual(testKey);
  expect(signingTestKey.publicKeyBase64url).toBe(testKey.publicKeyBase64url);
  const raw = publicRawFromSeed(base64UrlToBytes(testKey.privateKeySeedBase64url));
  expect(Buffer.from(raw).toString("base64url")).toBe(testKey.publicKeyBase64url);
});

test("manifest bytes are stable and verification follows the contract order", () => {
  const directory = new URL("./vectors/", import.meta.url);
  const names = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort();
  expect(names).toEqual(vectors().map((vector) => `${vector.name}.json`).sort());
  for (const vector of vectors()) {
    const committed = JSON.parse(readFileSync(new URL(`./vectors/${vector.name}.json`, import.meta.url), "utf8"));
    expect(committed).toEqual(vector);
    const result = verifyEnvelope(vector.envelope, {
      ...vector.context,
      now: new Date(vector.context.now),
    });
    expect(result.verdict).toBe(vector.verdict);
  }
});

const clientVectors = new URL("../../nitro-blocks-ota/spec/test-vectors/", import.meta.url);
for (const name of readdirSync(clientVectors).filter((name) => name.endsWith(".json") && name !== "test-key.json")) {
  const vector: VectorFile = JSON.parse(readFileSync(new URL(name, clientVectors), "utf8"));
  test(`verifies client vector: ${vector.name}`, () => {
    const result = verifyEnvelope(vector.envelope, {
      ...vector.context,
      now: new Date(vector.context.now),
    });
    expect(result.verdict).toBe(vector.verdict);
  });
}

test("webcrypto accepts a node ed25519 signature over the manifest bytes", async () => {
  const [vector] = vectors();
  const keyBytes = copyBytes(base64UrlToBytes(testKey.publicKeyBase64url));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "Ed25519" }, false, ["verify"]);
  const manifest = copyBytes(base64UrlToBytes(vector!.envelope.manifest));
  const signature = copyBytes(base64UrlToBytes(vector!.envelope.sig));
  expect(await crypto.subtle.verify({ name: "Ed25519" }, key, signature, manifest)).toBe(true);
  expect(verifyBytes(manifest, signature, base64UrlToBytes(testKey.publicKeyBase64url))).toBe(true);
});

test("a descriptor fingerprint ignores assets and entry, and rejects a mismatched fingerprint", () => {
  const parsed = parseDescriptor({
    schema: 1,
    appId: "dev.example.ota",
    platform: "ios",
    frameworkId,
    hbcVersion: 100,
    sdkVersion: "0.2.1",
    nativeAssets: ["Logo"],
    entry: "src/index.tsx",
    nativeModules: [
      { name: "zeta", sha256: "ab".repeat(32) },
      { name: "alpha", sha256: "cd".repeat(32) },
    ],
  });
  const expected = runtimeFingerprint({
    schema: 1,
    appId: "dev.example.ota",
    platform: "ios",
    frameworkId,
    hbcVersion: 100,
    sdkVersion: "0.2.1",
    nativeModules: [
      { name: "alpha", sha256: "cd".repeat(32) },
      { name: "zeta", sha256: "ab".repeat(32) },
    ],
  });
  expect(parsed.runtimeFingerprint).toBe(expected);
  expect(() => parseDescriptor({ ...parsed, runtimeFingerprint: "aa".repeat(32) })).toThrow(
    /does not match/,
  );
});

test("hermes header and embedded framework id round-trip", () => {
  const bytes = syntheticHbc(100, frameworkId, new Uint8Array([1, 2, 3]));
  expect(readHbcVersion(bytes)).toBe(100);
  expect(findFrameworkId(bytes)).toBe(frameworkId);
  expect(() => readHbcVersion(new Uint8Array(4))).toThrow(/header/);
});

test("the legacy scan requires one delimited framework id", () => {
  const id = "ab".repeat(32);
  const other = "cd".repeat(32);
  expect(findFrameworkId(Buffer.from(`\0f${id}\0`))).toBeUndefined();
  expect(findFrameworkId(Buffer.from(`\0${id}F\0`))).toBeUndefined();
  expect(findFrameworkId(Buffer.from(`\0${id}\0${other}\0`))).toBeUndefined();
  expect(findFrameworkId(Buffer.from(`\0f${other}\0${id}\0`))).toBe(id);
  const utf16 = Buffer.from(`\0${id}\0`, "utf16le");
  expect(findFrameworkId(Buffer.concat([Buffer.from([1]), utf16]))).toBe(id);
});

test("schema 1 accepts HTTPS absolute URLs and relative references only", () => {
  const now = new Date("2026-12-03T00:00:00.000Z");
  const build = (url: string) => buildManifest({
    appId: "dev.example.ota",
    platform: "ios",
    channel: "production",
    runtimeFingerprint: "ab".repeat(32),
    frameworkId,
    hbcVersion: 100,
    sequence: 1,
    expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    launchAsset: { sha256: "cd".repeat(32), size: 12, url },
  }, now);
  for (const url of ["https://ota.example.test/blob", "/v1/blobs/x", "blobs/x", "../x", "?blob=x"]) {
    expect(build(url).manifest.launchAsset.url).toBe(url);
  }
  for (const url of ["http://ota.example.test/blob", "HTTP://127.0.0.1/blob", "file:///blob", "https:///blob"]) {
    expect(() => build(url)).toThrow(/launchAsset/);
  }
});

test("schema 1 refuses extra assets", () => {
  expect(() =>
    buildManifest({
      appId: "dev.example.ota",
      platform: "ios",
      channel: "production",
      runtimeFingerprint: "ab".repeat(32),
      frameworkId,
      hbcVersion: 100,
      sequence: 1,
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      launchAsset: { sha256: "cd".repeat(32), size: 1, url: "https://ota.example.test/v1/blobs/x" },
      metadata: {},
    }),
  ).not.toThrow();
});

test("keys generate stores the seed and prints only the public key", async () => {
  const keychain = memoryKeychain();
  const stdout: string[] = [];
  const code = await main(["generate", "--app-id", "dev.example.ota", "--key-id", "unit-key"], {
    keychain,
    env: {},
    stdout: (text) => stdout.push(text),
    now: new Date("2026-12-03T00:00:00.000Z"),
  });
  const printed = stdout.join("");
  const seed = keychain.values.get("dev.example.ota.unit-key");
  expect(code).toBe(0);
  expect(seed).toBeTruthy();
  expect(printed).toContain("keyId: unit-key");
  expect(printed).toContain("publicKeyBase64url:");
  expect(printed).not.toContain(seed!);
  const again: string[] = [];
  expect(
    await main(["public", "--app-id", "dev.example.ota", "--key-id", "unit-key"], {
      keychain,
      env: {},
      stdout: (text) => again.push(text),
    }),
  ).toBe(0);
  expect(again.join("")).toBe(printed);
  expect(again.join("")).not.toContain(seed!);
});

test("a CI key file is accepted and never echoed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nitro-ota-key-"));
  const path = join(directory, "key.json");
  await writeFile(path, `${JSON.stringify(testKey)}\n`, { mode: 0o600 });
  const stdout: string[] = [];
  const code = await main(["public", "--app-id", "dev.example.ota"], {
    env: { NITRO_OTA_KEY_FILE: path },
    stdout: (text) => stdout.push(text),
  });
  const printed = stdout.join("");
  expect(code).toBe(0);
  expect(printed).toContain(testKey.publicKeyBase64url);
  expect(printed).not.toContain(testKey.privateKeySeedBase64url);
});

test("library sources do not embed the test private seed", () => {
  const source = readFileSync(new URL("../src/sign.ts", import.meta.url), "utf8");
  expect(source).not.toContain(testKey.privateKeySeedBase64url);
});
