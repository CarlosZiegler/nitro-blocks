import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { base64UrlToBytes, bytesToBase64Url } from "./base64url.ts";

const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");

export interface SigningKey {
  keyId: string;
  /** Raw 32-byte Ed25519 public key, base64url. Safe to embed in an app binary. */
  publicKeyBase64url: string;
  /** Raw 32-byte Ed25519 seed. Never log, print, or commit this outside a test fixture. */
  privateKeySeedBase64url: string;
}

export interface Envelope {
  manifest: string;
  keyId: string;
  alg: "ed25519";
  sig: string;
}

export function generateSigningKey(keyId: string): SigningKey {
  const { privateKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  return signingKey(keyId, new Uint8Array(seed));
}

export function signingKey(keyId: string, seed: Uint8Array): SigningKey {
  if (seed.byteLength !== 32) throw new Error("An Ed25519 seed is 32 bytes.");
  return {
    keyId,
    publicKeyBase64url: bytesToBase64Url(publicRawFromSeed(seed)),
    privateKeySeedBase64url: bytesToBase64Url(seed),
  };
}

export function publicRawFromSeed(seed: Uint8Array): Uint8Array {
  const derived = createPublicKey(privateKeyFromSeed(seed)).export({ format: "der", type: "spki" });
  return new Uint8Array(derived.subarray(-32));
}

export function signBytes(bytes: Uint8Array, key: SigningKey): Envelope {
  const signature = sign(null, bytes, privateKeyFromSeed(base64UrlToBytes(key.privateKeySeedBase64url)));
  return {
    manifest: bytesToBase64Url(bytes),
    keyId: key.keyId,
    alg: "ed25519",
    sig: bytesToBase64Url(signature),
  };
}

export function verifyBytes(bytes: Uint8Array, signature: Uint8Array, publicKey: Uint8Array): boolean {
  if (publicKey.byteLength !== 32 || signature.byteLength !== 64) return false;
  return verify(null, bytes, publicKeyFromRaw(publicKey), signature);
}

function privateKeyFromSeed(seed: Uint8Array) {
  return createPrivateKey({
    key: Buffer.concat([pkcs8Prefix, seed]),
    format: "der",
    type: "pkcs8",
  });
}

function publicKeyFromRaw(raw: Uint8Array) {
  return createPublicKey({
    key: Buffer.concat([spkiPrefix, raw]),
    format: "der",
    type: "spki",
  });
}
