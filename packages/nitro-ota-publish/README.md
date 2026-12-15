# nitro-ota-publish

Build and sign a NitroUI over-the-air manifest. This package is the publishing half of contract v1. The app verifies the same bytes with the public key that was compiled into it. The private seed never goes in the manifest, the logs, or `nitro-ship.json`.

The client package owns `packages/nitro-blocks-ota/spec/manifest-v1.md`. The bytes produced here follow that contract:

- The manifest is UTF-8 JSON in a fixed field order, with no extra whitespace. Those bytes are what gets signed.
- The envelope is `{"manifest":"<base64url>","keyId":"<id>","alg":"ed25519","sig":"<base64url>"}`. A verifier decodes `manifest`, checks `sig` over those exact bytes, and only then parses JSON.
- `assets` is always `[]`. v1 does not ship new images, fonts, or other files. They have to already be in the store binary.
- `rollback` is omitted, `{"to":"embedded"}`, or `{"to":"<updateId>"}`.

## Keys

`nitro-ota-keys generate --app-id <bundle-or-application-id>` creates an Ed25519 seed, stores it in the macOS Keychain, and prints only the key id and the public key. The Keychain item uses service `nitro-ota` and account `<appId>.<keyId>`.

```sh
node packages/nitro-ota-publish/bin/nitro-ota-keys.js generate --app-id dev.example.app
node packages/nitro-ota-publish/bin/nitro-ota-keys.js public --app-id dev.example.app --key-id <keyId>
```

CI reads a JSON file instead of the login Keychain. Point `NITRO_OTA_KEY_FILE` at `{ "keyId", "privateKeySeedBase64url" }` with mode `0600`. The file's key id has to match `--key-id` when both are set. The seed is never printed.

The public key is what you pin in the app and in the update server's `TRUSTED_PUBLIC_KEYS`. Rotating the root means shipping a new binary. An update cannot add a key the installed app does not already trust.

## Test key

`test/fixtures/test-key.json` is a **test** key, key id `test-2026-12`, public key `Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k`. Do not configure it on a production server. The signed cases in `test/vectors/` cover a valid envelope, a tampered manifest, an untrusted key, a replayed sequence, the wrong runtime fingerprint, an expired manifest, and an unsupported schema. `bun test` checks those files against the generator so a silent re-sign fails.

## Publish

`nitro-ship update` in the `nitro-blocks-ship` package is the command that builds the manifest, signs it with this package, and uploads it. The server in `packages/nitro-ota-server` stores the blob and the envelope. Admin calls use `Authorization: Bearer $NITRO_OTA_ADMIN_TOKEN`. There is no direct R2 write from the CLI.

A publish reads the channel, signs sequence + 1, uploads `PUT /v1/admin/blobs/<sha256>`, uploads `PUT /v1/admin/envelopes/<appId>/<platform>/<updateId>`, then `POST /v1/admin/channels/<appId>/<platform>/<channel>/promote` with `If-Match`. A lost race is retried once with a new update id.

## Runtime fingerprint

The fingerprint is the SHA-256 of the canonical native descriptor (sorted keys). It covers the app id, platform, Static Hermes framework id, Hermes bytecode version, and the optional SDK, layout, and native-module fields. It does not cover the app's JavaScript or its build number.

`nitro-ship` prefers the runtime descriptor packaged in `nitro-ota.json` in the store artifact. For older artifacts it checks for a descriptor sidecar, then falls back to the bytecode if it finds a single delimited 64-digit hexadecimal id in Latin-1 or UTF-16. The fallback includes `source: "hbc-header"` in the fingerprint. A publish is refused when the rebuilt bytecode's framework id or bytecode version differs from the recorded store build.

## Develop

```sh
pnpm --filter nitro-ota-publish typecheck
pnpm --filter nitro-ota-publish test
```

The package is TypeScript, MIT, and runs under Node's type stripping. It is private to this workspace.
