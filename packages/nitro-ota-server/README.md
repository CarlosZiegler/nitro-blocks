# nitro-ota-server

This package implements the Cloudflare Worker for NitroUI JavaScript updates and includes a minimal Wrangler configuration with no account ID or secrets. You can configure and deploy it directly with Wrangler. The [OTA server app](https://github.com/CarlosZiegler/nitro-blocks/blob/main/apps/ota-server/README.md) wraps the same Worker and provides a deployment template with a custom domain and public key configuration.

## Endpoints

- `GET /v1/{appId}/{platform}/{channel}/latest?fingerprint={runtimeFingerprint}&install={installId}` returns the signed envelope (`200`) or `204` when no release applies. The response is `cache-control: no-cache`.
- A release applies when its fingerprint matches, it has not expired, and the install's cohort bucket is below that release's rollout. The bucket is the first four big-endian bytes of `SHA-256(installId)`, modulo 100. Rollout `0` serves nobody. Rollout `100` serves every install. Older releases stay in the channel, so a 5% follow-up does not hide a previous 100% release. The highest matching sequence wins.
- `GET /v1/blobs/{sha256}` is immutable: `cache-control: public, max-age=31536000, immutable`. A missing blob is `404` with `cache-control: no-store`.
- Rollback is a newer signed manifest (`rollback.to` of `embedded` or an update id), not a separate flag on the pointer.

## Admin

Publishing goes through the Worker, not a direct R2 write from a laptop. Every admin route requires `Authorization: Bearer $ADMIN_TOKEN`. An empty token rejects every admin call. `TRUSTED_PUBLIC_KEYS` is a JSON object of `keyId` to the raw Ed25519 public key, base64url. Promote fails closed when that map is missing or invalid, so an unpinned key cannot move the channel pointer.

```
PUT  /v1/admin/blobs/{sha256}
PUT  /v1/admin/envelopes/{appId}/{platform}/{updateId}
GET  /v1/admin/channels/{appId}/{platform}/{channel}
POST /v1/admin/channels/{appId}/{platform}/{channel}/promote
```

Promote requires `If-Match` (`*` to create the channel). A concurrent promote loses with `412`.

Set the secrets with `wrangler secret put ADMIN_TOKEN` and `wrangler secret put TRUSTED_PUBLIC_KEYS` on the account you choose later. Do not commit them. `.dev.vars.example` shows the shape and pins only the public test key.

## Local

```sh
pnpm --filter nitro-ota-server test
pnpm --filter nitro-ota-server dev
```

`dev` runs `wrangler dev --local` on `127.0.0.1:8787`. Copy `.dev.vars.example` to `.dev.vars` for that process. `.dev.vars` is gitignored. Unit tests call the Worker with an in-memory bucket and do not need an account.
