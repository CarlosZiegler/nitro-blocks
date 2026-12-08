import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(
  readFileSync(new URL("./test-vectors/test-key.json", import.meta.url), "utf8"),
);
const privateKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from("302e020100300506032b657004220420", "hex"),
    Buffer.from(fixture.privateKeySeedBase64url, "base64url"),
  ]),
  format: "der",
  type: "pkcs8",
});
const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x;
if (publicKey !== fixture.publicKeyBase64url)
  throw new Error("The OTA test key seed does not match the public key");

export function signTestManifest(manifest) {
  // Whitespace makes tests reject verifiers that reserialize before checking the signature.
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
  return {
    manifest: bytes.toString("base64url"),
    keyId: fixture.keyId,
    alg: "ed25519",
    sig: sign(null, bytes, privateKey).toString("base64url"),
  };
}
