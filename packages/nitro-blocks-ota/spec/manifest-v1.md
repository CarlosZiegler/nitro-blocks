# NitroOTA manifest v1

The check endpoint is
`GET {base}/v1/{appId}/{platform}/{channel}/latest?fingerprint={runtimeFingerprint}&install={stable install id}`.
It returns HTTP 200 with an `application/json` envelope, or HTTP 204 when
nothing applies. The install ID is opaque and stable for the installation.
The blob endpoint is `GET {base}/v1/blobs/{sha256}` and responses are immutable
with `Cache-Control: public, max-age=31536000, immutable`.

The envelope is a JSON object with four string fields.

| Field | Value |
| --- | --- |
| `manifest` | Unpadded base64url of the exact UTF-8 manifest bytes |
| `keyId` | ID of an app-trusted Ed25519 public key |
| `alg` | `ed25519` |
| `sig` | Unpadded base64url of the Ed25519 signature over those exact bytes |

Decode the manifest and verify the signature against the key for `keyId`
before parsing the manifest JSON. Verify the received bytes directly.
Manifest JSON has no canonical serialization requirement.

The manifest is a UTF-8 JSON object with these fields.

| Field | Value |
| --- | --- |
| `schema` | Integer `1` |
| `appId` | Bundle or application identifier |
| `platform` | `ios` or `android` |
| `channel` | Channel string |
| `runtimeFingerprint` | SHA-256 hex of the canonical native descriptor |
| `frameworkId` | Static Hermes framework ID computed by `nitro-ui-bundler` |
| `hbcVersion` | Integer Hermes bytecode version |
| `updateId` | UUIDv7 string |
| `sequence` | Integer strictly increasing per app ID, platform and channel |
| `createdAt`, `expiresAt` | RFC 3339 UTC timestamps |
| `launchAsset` | Object with `key: "main"`, `sha256` (hex), `size` (bytes), `contentType: "application/vnd.hermes.hbc"`, and `url` (absolute HTTPS or relative to the manifest URL) |
| `assets` | Empty array in v1. Images and fonts must already exist in the binary. |
| `rollback` | Optional object with `to: "embedded"` or `to: "<updateId>"` |
| `metadata` | Object with application-defined data |

The client requires a matching app ID, platform, channel, runtime fingerprint,
framework ID and bytecode version. A fresh manifest must expire after the
current time and advance the durable sequence for that scope. Expiry governs
admission, so a previously staged or healthy bundle can launch offline after
expiry while its signature, compatibility and file integrity still verify.

A rollback advances the same sequence and applies at the next process start.
An update ID refers to a compatible, verified local bundle. The rollback
manifest still contains the required launch asset fields. Its target is
resolved locally using the target's original signed envelope.

The test vectors use a public fixture key. Its seed is committed solely to
allow reproducible tests. A shipping app must trust its own public keys.

## Public release metadata

Metadata is signed and travels with the public manifest. Nitro Ship and Nitro
OTA UI use these optional keys.

| Key | Value |
| --- | --- |
| `message` | Plain-text release summary |
| `changelog` | Object with arrays of plain-text entries under `breaking`, `features`, `fixes`, `performance`, or `other` |
| `critical` | Boolean. A value of `true` requests a required update prompt. |
| `version` | Display version of the target store build |
| `sourceCommit` | Full Git commit hash of the source revision. Nitro Ship includes it when publishing with `--changelog-from-git`. |

Nitro Ship limits metadata to 8 KiB in UTF-8. Both Nitro Ship and Nitro OTA UI
strip bidirectional and zero-width controls from release text and cap changelog
entries at 300 Unicode code points.

## Runtime descriptor

The build emits the native compatibility object with `schema`, `appId`,
`platform`, `frameworkId`, `hbcVersion`, `hermesRevision`, `sdkVersion`,
`layoutProvider`, and `nativeModules`. Each native module entry has a
`name` and a SHA-256 `sha256` digest. Sort these entries by name.
Fingerprint the UTF-8 compact JSON of that object with lexicographically
sorted object keys and no trailing newline. The signed manifest uses the
lowercase hex digest.

Channel and public keys configure the installed app. Entry path, native
asset names, and the embedded HBC digest and size accompany the publisher
descriptor. Those fields are outside the fingerprint.
