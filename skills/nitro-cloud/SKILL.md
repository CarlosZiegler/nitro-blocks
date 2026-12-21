---
name: nitro-cloud
description: Use when an agent operates a Nitro Cloud installation through its MCP server or `nitro-ship cloud`: bootstrapping projects, registering app bundles and ingest keys, creating or revoking tokens, setting OTA servers and channels, inspecting builds, updates and crash stacks, or checking release health.
---

# Operate Nitro Cloud

Read the [agent guide](https://nitroblocks.dev/docs/nitro-cloud-agents/) for client and API examples. Use an untracked Nitro Ship config and pass its absolute path with `--config`. Set `cloud.url` to the Cloud origin and `cloud.token` to a Keychain, 1Password, environment or private file reference. `NITRO_CLOUD_TOKEN` overrides that reference. Use `--url` with an injected environment token when bootstrapping without a config. Never print bearer tokens or commit project IDs or ingest keys.

## Connect

- Use Streamable HTTP at `https://cloud.example.com/mcp` with a Bearer token, or set your client to run `nitro-ship mcp --config /path/to/nitro-ship.local.json` over stdio.
- Discover tools with `tools/list`. An authenticated GET to `/mcp` returns 405. For generic proxy errors, check the URL, token and scope. Check direct HTTP status if needed. If you hit 429 after failed token checks, wait for `Retry-After` before correcting and retrying.
- Use `nitro-ship cloud --help` and `--json` for CLI automation.

## Bootstrap

1. Have a dashboard administrator create the first credential under **Account automation tokens**. Call `projects_list` to find an existing project. Call `projects_create` with an account token if needed.
2. Call `apps_register` with `admin` for each exact release bundle ID and platform. Each pair belongs to one project. Read the public key with `apps_ingest_key`. Use `read` or `admin` for reads. A reporting token with only `builds:write` gets 403 on management app calls.
3. Issue a project reporting token with `nitro-ship cloud tokens create --project "$PROJECT_ID" --name ship --scopes builds:write,updates:write --save-token "$PRIVATE_FILE" --json`. Use a new private path outside Git. For MCP, run `nitro-ship cloud tokens prepare --save-token "$PRIVATE_FILE" --json` and pass its `tokenHash` to `tokens_create`. The plaintext stays in the file. Dashboard tokens appear once. Revoke lost or replaced tokens. Select `admin` explicitly for management and hold every scope you delegate.
4. Set `cloud.projectId` in the local Nitro Ship config. Generate the Release `nitro-observe.json` with the Cloud endpoint, the platform's public ingest key and the app's consent policy. Wire native launch and crash hooks. [Producer setup](https://nitroblocks.dev/docs/self-host-nitro-cloud/#4-sign-in-and-connect-your-producers)
5. Use `ota_server_set` for each app's origin and channels. Add that origin to `OTA_ADMIN_ORIGINS` and configure the matching `OTA_ADMIN_TOKEN` for channel sync.

## Inspect a release

Use `builds_list` and `build_get` for phases, fingerprints and artifacts. Check `health_get` and `updates_list` after a signed OTA publication or rollback with the `nitro-ship` skill. For a crash, pass the app and group IDs from `crashes_list` to `crash_get`. For unresolved Hermes offsets, check the source map for the failing bundle SHA-256.
