import { readFileSync, writeFileSync } from "node:fs";
import { signTestManifest } from "./sign-test-manifest.mjs";

const key = JSON.parse(
  readFileSync(new URL("./test-vectors/test-key.json", import.meta.url), "utf8"),
);
const manifest = {
  schema: 1,
  appId: "com.example.nitroui",
  platform: "ios",
  channel: "preview",
  runtimeFingerprint: "a".repeat(64),
  frameworkId: "b".repeat(64),
  hbcVersion: 100,
  updateId: "019ae9d9-a000-7000-8000-000000000001",
  sequence: 10,
  createdAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  launchAsset: {
    key: "main",
    sha256: "c".repeat(64),
    size: 1024,
    contentType: "application/vnd.hermes.hbc",
    url: "/v1/blobs/" + "c".repeat(64),
  },
  assets: [],
  metadata: {},
};
const context = {
  now: "2026-12-03T00:00:00.000Z",
  runtimeFingerprint: manifest.runtimeFingerprint,
  highestSequence: 9,
  publicKeys: { [key.keyId]: key.publicKeyBase64url },
};
const tampered = { ...manifest, metadata: { changed: true } };
const cases = [
  ["valid", manifest],
  [
    "tampered-manifest",
    tampered,
    { ...signTestManifest(manifest), manifest: signTestManifest(tampered).manifest },
  ],
  ["wrong-key", manifest, { ...signTestManifest(manifest), keyId: "unknown-key" }],
  ["replay", { ...manifest, sequence: 8 }],
  ["wrong-fingerprint", { ...manifest, runtimeFingerprint: "d".repeat(64) }],
  ["expired", { ...manifest, expiresAt: "2026-12-02T00:00:00.000Z" }],
  ["unsupported-schema", { ...manifest, schema: 2 }],
];
for (const [name, payload, envelope = signTestManifest(payload)] of cases) {
  const verdict = name === "tampered-manifest" ? "tampered" : name;
  const vector = { name, verdict, context, envelope, manifest: payload };
  writeFileSync(
    new URL(`./test-vectors/${name}.json`, import.meta.url),
    JSON.stringify(vector, null, 2) + "\n",
  );
}
