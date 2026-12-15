# ota-server

A deployment template for NitroUI apps with one Cloudflare Worker and one R2 bucket. Copy this folder within your Nitro Blocks workspace to use the template. The same Worker can also be deployed directly from [`packages/nitro-ota-server`](../../packages/nitro-ota-server/README.md) using the package's minimal Wrangler configuration. This app adds a custom domain and public keys to the Wrangler configuration.

The server stores signed bytecode and signed manifests. It cannot sign anything itself. The private signing seed stays on the machine that publishes, so a leaked admin token can upload files but cannot make an install accept them.

## Deploy your own OTA server in 5 minutes

You need a Cloudflare account with a zone for the update hostname, R2 enabled, and `pnpm exec wrangler login` done on your Mac. Run the commands from this folder.

1. **Create the bucket.**

   ```sh
   pnpm exec wrangler r2 bucket create my-app-ota
   ```

2. **Generate the signing key** for your app id. The seed goes into the macOS Keychain (service `nitro-ota`, account `<appId>.<keyId>`). The command prints only the key id and the public key.

   ```sh
   node ../../packages/nitro-ota-publish/bin/nitro-ota-keys.js generate --app-id com.example.myapp
   ```

3. **Fill in `wrangler.jsonc`.** Replace each value marked `REPLACE`:

   | Field | Value |
   | --- | --- |
   | `name` | The Worker name, for example `my-app-ota` |
   | `routes[0].pattern` | The update hostname on a zone in the same account, for example `ota.example.com` |
   | `r2_buckets[0].bucket_name` | The bucket from step 1 |
   | `vars.TRUSTED_PUBLIC_KEYS` | A JSON string of key id to public key from step 2, such as `"{\"ota-2026-12-03-1a2b3c4d\":\"<public key>\"}"` |

   Add `account_id` when your login can see several accounts, preferably in a git-ignored copy (see [Keep your deployment values private](#keep-your-deployment-values-private)). Public keys are not secret. Keeping them in this file means a key change shows up in code review.

4. **Create the admin token** without printing it. Store it in the Keychain, then pipe it into the Worker secret:

   ```sh
   token="$(openssl rand -base64 48 | tr '+/' '-_' | tr -d '=\n')"
   printf 'add-generic-password -U -s "nitro-ota" -a "admin.ota.example.com" -w "%s"\n' "$token" | security -i
   unset token
   security find-generic-password -s nitro-ota -a admin.ota.example.com -w | tr -d '\n' \
     | pnpm exec wrangler secret put ADMIN_TOKEN
   ```

   Passing the token through `security -i` keeps it off the process list. Never commit it or put it in `vars`.

5. **Deploy and check.** The first deploy creates the DNS record and the certificate for the custom domain.

   ```sh
   pnpm exec wrangler deploy
   curl -i "https://ota.example.com/v1/com.example.myapp/ios/production/latest?fingerprint=$(printf 'ab%.0s' $(seq 32))&install=probe"
   ```

   An empty channel answers `204 No Content`. An admin call without the token answers `401`.

## Point the app at the server

In the app, set the channel, the HTTPS origin and the same public key that the server pins. In the workspace example, that is [`apps/example/ota/config.json`](../example/ota/config.json):

```json
{
  "channel": "production",
  "baseURL": "https://ota.example.com",
  "publicKeys": { "ota-2026-12-03-1a2b3c4d": "<public key>" }
}
```

Add the server and key id to `nitro-ship.json` so `nitro-ship update` needs no extra flags:

```json
{ "ota": { "server": "https://ota.example.com", "keyId": "ota-2026-12-03-1a2b3c4d" } }
```

The public keys are compiled into the store binary. Ship a store build with this configuration, and let `nitro-ship release` record it. An update can only target a build that `nitro-ship` recorded, because the update must match that build's runtime fingerprint.

## Publish an update

Run these from the app directory. The admin token is read from the Keychain into the environment of one command and never echoed.

```sh
pnpm exec nitro-ship update --platform ios --channel production --rollout 5 --dry-run

NITRO_OTA_ADMIN_TOKEN="$(security find-generic-password -s nitro-ota -a admin.ota.example.com -w)" \
  pnpm exec nitro-ship update --platform ios --channel production --rollout 5
```

The dry run rebuilds the bytecode and compares it with the recorded store build. It does not upload. The real command uploads the bytecode by its SHA-256, uploads the signed envelope, then moves the channel pointer with a conditional write. It prints the sequence and the update id. Installs download the update on one launch and run it on the next.

## Channels and rollout

A channel is any name made of letters, digits, `_` or `-`, such as `production` or `beta`. Each installed binary asks for one channel, the one compiled into it. Use a separate channel for testers by shipping a store build with that channel in its configuration.

`--rollout` is a percentage from 0 to 100. The server hashes each install id into a stable bucket from 0 to 99 and serves a release when the bucket is below the release's percentage. To widen a release, publish the same code again with a higher percentage. That is a new signed sequence that reuses the same bytecode. `--rollout 0` uploads a release that nobody receives yet.

The channel keeps every release. For each request, the newest release whose runtime fingerprint, expiry and rollout match wins. An install on an older store build keeps receiving the updates made for that build.

## Roll back

A rollback is a newer signed manifest, not a delete:

```sh
NITRO_OTA_ADMIN_TOKEN="$(security find-generic-password -s nitro-ota -a admin.ota.example.com -w)" \
  pnpm exec nitro-ship update --platform ios --channel production --rollout 100 --rollback embedded
```

`--rollback embedded` returns installs to the bytecode inside the store binary. `--rollback <updateId>` returns them to an earlier update that is still in the channel. Installs apply the rollback on their next launch. On the device, an update that fails before its first screen is quarantined and the app returns to the last healthy bytecode, without waiting for a rollback.

## Rotate

- **Admin token**: create a new one with step 4 and run `wrangler secret put ADMIN_TOKEN` again. The old token stops working at once.
- **Signing key**: generate a new key, add it to `TRUSTED_PUBLIC_KEYS` and to the app's `publicKeys`, and ship a store build. Remove the old key from both after the old builds are gone. An update cannot add a key the installed binary has never seen.

## Develop locally

```sh
cp .dev.vars.example .dev.vars
pnpm dev
pnpm test
```

`pnpm dev` runs the Worker with a local bucket on `127.0.0.1:8787`. `.dev.vars` trusts only the public half of the committed test key, and it is gitignored. The tests check that the template keeps secrets and account values out of git and that the committed example app config trusts no key.

## Keep your deployment values private

`wrangler.jsonc` is a template with placeholders. Copy it to `wrangler.private.jsonc` (git-ignored), set your `account_id`, route, bucket and `TRUSTED_PUBLIC_KEYS` there, and deploy with `pnpm exec wrangler deploy --config wrangler.private.jsonc`. The example app reads its update server and trusted keys from `apps/example/ota/config.local.json` (git-ignored) when that file exists, and from the placeholder `apps/example/ota/config.json` otherwise.
