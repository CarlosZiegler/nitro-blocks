import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { signTestManifest } from "../spec/sign-test-manifest.mjs";

const { manifest: base } = JSON.parse(
  readFileSync(new URL("../spec/test-vectors/valid.json", import.meta.url)),
);
const { appId, platform, channel, runtimeFingerprint, frameworkId, hbcVersion } = base;
const context = { appId, platform, channel, runtimeFingerprint, frameworkId, hbcVersion };
const header = Buffer.from("c61fbc03c103191f64000000", "hex");
function publication(sequence, label, rollback) {
  const bundle = Buffer.concat([header, Buffer.from(label)]);
  const hash = createHash("sha256").update(bundle).digest("hex");
  const updateId = `019ae9d9-a000-7000-8000-${String(sequence).padStart(12, "0")}`;
  const manifest = {
    ...base,
    updateId,
    sequence,
    expiresAt: "2099-01-01T00:00:00Z",
    launchAsset: {
      ...base.launchAsset,
      size: bundle.length,
      sha256: hash,
      url: `/v1/blobs/${hash}`,
    },
    ...(rollback ? { rollback: { to: rollback } } : {}),
  };
  return { updateId, bundle: bundle.toString("base64"), envelope: signTestManifest(manifest) };
}
const b = publication(10, "healthy launch");
const c = publication(11, "unconfirmed candidate");
const embedded = publication(12, "rollback directive", "embedded");
const rollbackToB = publication(13, "rollback directive", b.updateId);
writeFileSync(
  new URL("launch-fixtures.json", import.meta.url),
  JSON.stringify({ context, b, c, embedded, rollbackToB }, null, 2) + "\n",
);
