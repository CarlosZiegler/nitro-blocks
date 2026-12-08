import { createPublicKey, verify } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const ownVectors = fileURLToPath(new URL("../spec/test-vectors/", import.meta.url));
const directory = process.env.NITRO_OTA_VECTOR_DIR || ownVectors;
const read = (root, name) => JSON.parse(readFileSync(resolve(root, name), "utf8"));
function verdict({ envelope, manifest, context }) {
  assert.equal(envelope.alg, "ed25519");
  const bytes = Buffer.from(envelope.manifest, "base64url");
  const key = context.publicKeys[envelope.keyId];
  if (!key) return "wrong-key";
  const publicKey = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: key }, format: "jwk" });
  if (!verify(null, bytes, publicKey, Buffer.from(envelope.sig, "base64url"))) return "tampered";
  const parsed = JSON.parse(bytes);
  if (manifest !== undefined) assert.deepEqual(parsed, manifest);
  if (parsed.schema !== 1) return "unsupported-schema";
  if (parsed.runtimeFingerprint !== context.runtimeFingerprint) return "wrong-fingerprint";
  if (Date.parse(parsed.expiresAt) <= Date.parse(context.now)) return "expired";
  if (parsed.sequence <= context.highestSequence) return "replay";
  return "valid";
}

for (const name of readdirSync(directory).filter(
  (name) => name.endsWith(".json") && name !== "test-key.json",
)) {
  const vector = read(directory, name);
  test(vector.name, () => assert.equal(verdict(vector), vector.verdict));
}
