# Nitro Cloud

A self-hostable dashboard for NitroUI apps, in the spirit of the Expo dashboard: which binary reached the store, which HBC each install ran, and what happened after launch. It runs on your own Cloudflare account as one Worker (TanStack Start), a D1 database and a private R2 bucket. Nothing in this directory deploys by itself.

- **Builds**: one record per `nitro-ship` build attempt, including attempts that fail before an artifact exists. Phases, commit, redacted error and log tail, runtime fingerprint and descriptor, embedded HBC digest, other builds with the same fingerprint, an optional private artifact and a QR code for TestFlight, Play Console or a 24-hour download link.
- **Submissions**: each App Store Connect or Google Play upload with the status the store confirmed (`uploaded`, `processing`, `available_to_testers`, `failed`, `unknown`).
- **Channels and updates**: signed OTA publications indexed from `nitro-ship update` and from the OTA Worker's channel state (rollout, sequence, rollback target, history, last sync).
- **Adoption funnel** per update: offered → staged → executed → confirmed, with rejections, rollbacks and launch failures, counted as distinct pseudonymous installs; bootstrap success rate; installs whose last launch ran the update.
- **Launch health**: failed launches, fallbacks and rollbacks recorded by `nitro-blocks-observe` in the native host before JavaScript starts, and recent sessions with the code each launch ran.
- **Crashes**: crash-free sessions and users per app version and per OTA update, top crash groups, affected device models and OS versions, and a page per group with the symbolicated stack of its latest crash, occurrences per day and the releases it appeared in.

The app keeps talking to the OTA Worker directly. If Nitro Cloud, GitHub sign-in or the network is down, launches, offline starts and update checks work as before.

## API

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `PUT /v1/projects/{projectId}/builds/{buildId}` | API token, `builds:write` | Create or update a build attempt (idempotent; a late `running` never reopens a finished build). |
| `PUT /v1/builds/{buildId}/submissions/{submissionId}` | API token, `builds:write` | Record a store submission attempt. |
| `PUT /v1/projects/{projectId}/updates/{updateId}` | API token, `updates:write` | Record a publication confirmed by the OTA server. |
| `POST /v1/builds/{buildId}/artifacts`, `PUT /v1/artifacts/{id}/content` | API token, `builds:write` | Reserve, then stream a file into private R2; R2 verifies the SHA-256, the Worker the size. |
| `GET /artifacts/{id}/download` | dashboard session or a signed 24-hour link | Download a verified artifact. |
| `PUT /v1/projects/{projectId}/sourcemaps/{bundleSha256}` | API token, `builds:write` or `updates:write` | Store the source map of one Hermes bytecode bundle (idempotent, up to 32 MiB). |
| `POST /v1/ingest/events` | public ingest key (`x-nitro-ingest-key`) | Device event batches from `nitro-blocks-observe`. |
| `GET /auth/github/login`, `/auth/github/callback`, `POST /auth/logout` | | GitHub OAuth with browser-bound, single-use `state` and PKCE. |

Request bodies follow [`nitro-blocks-cloud-contract`](../../packages/nitro-blocks-cloud-contract). IDs born on the producer are UUIDv7, so retries update the same row.

Ingestion accepts at most 100 events or 64 KiB per batch, of which at most 10 crashes with 64 frames each, and drops events older than eight days or more than an hour in the future. Before reading the body, the Worker applies edge limits of 120 batches per source IP, 300 per ingest key and 1,200 total per minute. D1 also reserves up to 300 batches per project and 1,200 total per UTC minute across Cloudflare locations. Accepted traffic remains subject to 30 batches per install per minute at the edge. A rejected request receives HTTP 429 with `Retry-After`.

Event writes and daily counts commit in one D1 transaction. Events are deduplicated by app and event ID, and only a newly recorded session can advance an install’s current update. The edge uses Cloudflare’s source IP header for limiting. The ingestion limiter stores no IP addresses in D1. API token authentication keeps short-lived failure counters keyed by a SHA-256 digest of the connecting IP. [Cloudflare Workers rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Data and privacy

The schema is in [`migrations/`](migrations/): organizations, users, memberships, projects, apps, API tokens, runtimes, builds, artifacts, submissions, updates, channel states, rollout actions, installations, sessions, events, daily metrics, crashes, crash groups and source maps.

- Devices send a random per-app install id. The Worker stores only `HMAC-SHA256(INSTALL_HASH_SALT, appId:installId.toLowerCase())`; the raw id is never written. It is unrelated to the OTA server's cohort id.
- Events carry the app id and version, build number, runtime fingerprint, channel, OS major and minor version, the hardware model identifier (`iPhone16,2`, `Pixel 7a`), the update involved and an enumerated reason. There are no names, accounts, e-mail addresses, device names, locales or IP addresses.
- Crash reports carry frames with file and binary base names, never device paths. Error messages are scrubbed on the device and again on ingest (e-mail addresses, URL query strings, secrets, UUIDs, home directories, runs of five or more digits) and cut to 300 characters. Source maps hold project-relative paths and no source code; they are stored in R2 under `sourcemaps/<app id>/`.
- Raw events, sessions, installs and crashes are deleted after 14 days, daily aggregates and crash groups after 90 days, source maps after 365 days, artifacts after `ARTIFACT_RETENTION_DAYS` (30 by default). The cron trigger runs the cleanup every 15 minutes, together with the OTA channel sync.
- API tokens and browser sessions are stored as SHA-256 digests. The OTA admin token, GitHub client secret and install salt are Worker secrets. Ed25519 signing seeds, App Store Connect keys and keystores never reach the Cloud.
- For EU data residency, create the D1 database and the R2 bucket with an EU jurisdiction.

The retention cron removes expired artifact records with the D1 cleanup and queues their R2 keys for deletion. The queue survives R2 outages and retries on later runs. Worker logs report failures, pending object count and the age of the oldest pending deletion.

A persistent pseudonymous identifier can still be personal data under the GDPR and LGPD. Document the purpose and legal basis in your privacy policy, declare diagnostics in the stores, and use `requireConsent` in `nitro-blocks-observe` where your market or purpose needs consent.

## Run locally

```sh
pnpm install
cp apps/nitro-cloud/.dev.vars.example apps/nitro-cloud/.dev.vars   # then edit; gitignored
pnpm --filter nitro-cloud db:migrate:local
pnpm --filter nitro-cloud dev                                      # http://127.0.0.1:8790
```

With `DEV_LOGIN=1`, the sign-in page offers a local developer sign-in on `127.0.0.1` and `localhost` only. Create a project, then an API token under Settings, and add a `cloud` block to `nitro-ship.json` ([Nitro Ship](../../packages/nitro-blocks-ship/README.md#report-to-nitro-cloud)).

To look at the dashboard with demo data, seed the local D1 after the migrations (local demo only; never point it at a deployed database):

```sh
pnpm --filter nitro-cloud db:seed:local
```

`scripts/seed-demo.ts` writes deterministic SQL (about 140 builds over 45 days, 13 updates with a bad release and its rollback, 800 installs with sessions and events) and runs it with `wrangler d1 execute DB --local`. It only touches the local Miniflare state in `.wrangler/`. It resets the two demo projects, Lumen Notes and Atlas Field (left empty to show the empty states), in the installation's oldest organization, which the local developer sign-in joins.

## Metrics

Every number comes from data the producers sent; a chart without data shows an empty state. Windows are UTC calendar days ending today ("last 7 days" is today so far plus the six days before). Device detail (sessions, events, installs) is kept 14 days, so device cards offer 7 and 14 days; build cards offer 7, 14 and 30. Percentiles use the nearest rank. The SQL is in `src/data/trends.ts`, the pure aggregations in `src/lib/stats.ts`, both covered by `test/metrics.test.ts` (windows, empty projects, project isolation, version upgrades inside a window, rollbacks with several reasons, session ids repeated across apps).

| Metric | Source | Definition |
| --- | --- | --- |
| Build success rate | nitro-ship build reports | succeeded / (succeeded + failed) of the attempts started in the window; canceled and running are not outcomes |
| Build time p50 / p95 per platform | build reports | start to finish of successful builds |
| Artifact size and jumps | build reports | size of each successful build's artifact; a change of 10 % or more against the previous build of the same platform, profile and kind is flagged |
| Commit to testers | build reports (`git.committedAt`) and submissions | commit time to the first `available_to_testers` confirmation (TestFlight, a Play testing track) |
| OTA adoption per update | nitro-blocks-observe `ota_ready` and sessions | installs that confirmed the update / eligible installs (same app, channel and runtime fingerprint, launched in 14 days), cumulative per day |
| Rollback rate, failed-apply rate | nitro-blocks-observe | installs that rolled the update back / installs that ran it; installs that rejected it / installs offered it. The Health rollback count is distinct installs over every reason |
| Launch-failure-free sessions and users per app version | nitro-blocks-observe `session_started`, `launch_failed` | sessions (installs) without a failed launch. The project total counts an install once even if it ran several versions in the window; the per-version rows count it under each version it ran. Crashes after the first screen are in the crash-free rates below |
| Crash-free sessions and users per app version and per OTA update | nitro-blocks-observe `session_started`, `crash` | sessions without a fatal crash (`native_crash`, `js_fatal`, `anr`) / sessions started in the window; installs without one / installs. A crash counts toward the session, version and update (or embedded bundle) that crashed, even when it was reported by a later launch after a rollback. The SQL is in `src/data/crashes.ts`, covered by `test/crashes.test.ts` |
| Top crash groups | `crash` events | crashes and distinct installs per group in the window. A group is the first 16 hex digits of the SHA-256 of the kind class, the exception type and the top three in-app frames after symbolication (function and source file for JavaScript, without line numbers) |
| Affected models and OS versions | `crash` events | distinct installs and crashes per device model and OS version, for the project and for each group |
| Active devices by app version, runtime and OS | sessions | installs whose newest launch is in the window, by that launch's version, fingerprint and OS |
| Failed launches per day | daily counts (90 days) | `launch_failed` / `session_started` per device-reported UTC day |

### End-to-end proof on your machine

`scripts/simulate-local.ts` drives the real producers against a local Cloud and a local `nitro-ota-server` (it refuses any non-loopback URL): build and submission history through nitro-ship's Cloud reporter, nitro-blocks-observe device batches, `nitro-ship update` with the committed test key, and devices that check the OTA server, verify and download what it serves and report the outcome. It writes everything it sent to `--out` for reconciliation. Use an empty state directory (`NITRO_CLOUD_STATE`) and no seed. See the header of the script for the steps.

## Charts

The charts come from [Bklit UI](https://github.com/bklit/bklit-ui) (MIT, Copyright (c) 2026 uixmat), installed with the shadcn CLI from its registry (`components.json`, `pnpm dlx shadcn add @bklit/area-chart @bklit/bar-chart @bklit/line-chart @bklit/sparkline @bklit/funnel-chart …`). Bklit Studio, the paid product, is not used.

- The source lives in `src/components/charts/`, with the license in `src/components/charts/LICENSE-bklit-ui`. Only the files the dashboard imports are kept; the unused registry extras (ring, band, lollipop, squares, projection line, pattern fills, stat flow) were removed, so add them again from the registry if you need them.
- One local change: `sparkline.tsx` casts a ref because `motion` resolves a second `@types/react` copy in this monorepo. Reapply it when you update the components from the registry.
- Tailwind v4 is loaded only for these files: `src/styles/charts.css` imports the theme and utilities without preflight and scans only `src/components/charts/`. It maps every Bklit `--chart-*` variable onto the app tokens in `src/styles/app.css`, so light and dark follow the app theme. It also scans `src/components/reui/` and `src/components/ui.tsx` for the ReUI components below.
- `src/components/viz.tsx` wraps them for the dashboard: time series, daily bars, sparklines and the update funnel, each with a tooltip, an empty state, a legend for two or more series and a "Show data" table. With reduced motion the reveal animation is off.
- The palette is one accent (orange), blue and aqua for iOS and Android, red only for failures and grays for context. It was checked for color-vision deficiency separation and contrast in both themes; succeeded and failed builds use gray and red rather than green and red for that reason.

## Cards, badges and tables (ReUI)

The layout follows [ReUI](https://github.com/keenthemes/reui) (MIT, Copyright (c) 2025 Keenthemes Inc). Two components come from its shadcn registry (`"@reui": "https://reui.io/r/base-nova/{name}.json"` in `components.json`, `pnpm dlx shadcn add @reui/frame @reui/badge`):

- `src/components/reui/frame.tsx`: every card (`Card`, `Kpi` in `src/components/ui.tsx`): the header and footer sit on a muted frame, the content on a raised panel.
- `src/components/reui/badge.tsx` (uses `@base-ui/react`): status chips in the light variants. Its `success`, `warning`, `info` and `destructive` tokens are mapped in `src/styles/charts.css` onto the app's status colors, which meet WCAG AA on their tints.
- The license is in `src/components/reui/LICENSE-reui`.
- Local change: the registry's `cn` import points at `src/lib/utils.ts`.

The ReUI data grid and filters were not installed: they bring TanStack Table, TanStack Virtual and dnd-kit (about 0.5 MB of source) for tables of at most a few hundred rows. The same patterns (tabs with counts, search, sortable headers, rows per page and page buttons) are our own small code in `src/components/table.tsx` and `src/components/table-model.ts`, and the period selects slice the loaded 30 days on the client.

Page text lives in one `copy` object at the top of each route file; there is no i18n catalog yet.

## Agent access

Use the [Nitro Cloud skill](../../skills/nitro-cloud/SKILL.md), `nitro-ship cloud --help`, or the [agent and management API guide](https://nitroui.zietec.dev/docs/nitro-cloud-agents/). The management API uses `/api/v1`. Build reporting and device ingestion use `/v1`.

- Connect with an authenticated Streamable HTTP POST to `/mcp`, or use `nitro-ship mcp` as a stdio proxy. An authenticated GET returns 405. The proxy reports upstream 401, 403 and 429 as generic errors. Check the URL, bearer token and scope.
- Mint the first account credential under **Account automation tokens**. Only account tokens expose `projects_create`. Issue project tokens for one project. Use `read` for diagnostics, `builds:write` for build reporting and `updates:write` for publication reporting. Select `admin` explicitly for management. Token issuers need each scope they delegate.
- Register apps with an admin credential. Each bundle ID and platform pair belongs to one project. `builds:write` can enroll an app via a build report. It gets 403 on the management app list and registration endpoints.
- Save plaintext when it is revealed, or create it locally with `nitro-ship cloud tokens create --save-token`. For MCP, prepare it with `nitro-ship cloud tokens prepare --save-token` and send `tokenHash` to `tokens_create`. Revoke lost or replaced tokens in Settings. After 20 failed token checks per IP in a UTC minute, subsequent checks return 429 with `Retry-After: 60`.

## Deploy to your account

1. Set `CLOUDFLARE_ACCOUNT_ID` or Wrangler's `account_id` when you can access multiple accounts. An interactive run may wait at the account picker. Use `CLOUDFLARE_ENV` or `--env` for named environments and verify the selected bindings.
2. Run `wrangler d1 create nitro-cloud --jurisdiction eu` and `wrangler r2 bucket create nitro-cloud-artifacts --jurisdiction eu` if you need EU storage. Copy `wrangler.jsonc` to `wrangler.private.jsonc` (git-ignored), bind D1 and private R2 and configure your hostname and `account_id` there, and build and deploy with `NITRO_CLOUD_WRANGLER_CONFIG=wrangler.private.jsonc pnpm run deploy`.
3. Create a GitHub OAuth App with the callback `https://<your host>/auth/github/callback`. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `INSTALL_HASH_SALT` (32+ random characters) and `ADMIN_GITHUB_IDS` as Worker secrets. Set `OTA_ADMIN_TOKEN` and the comma-separated `OTA_ADMIN_ORIGINS` for channel sync.
4. Save the existing database's Time Travel bookmark with `wrangler d1 time-travel info DB`. From this directory, apply `wrangler d1 migrations apply DB --remote --config wrangler.private.jsonc` before deploying. Migration `0005_management.sql` rebuilds `api_tokens` and preserves its existing IDs and digests.
5. Sign in, create a project, register each platform and release bundle ID, and issue scoped reporting tokens in Settings. Put the Cloud origin and project ID in an untracked Nitro Ship config and inject `NITRO_CLOUD_TOKEN`. Generate the Release observation resource with each platform's public ingest key. Keep project IDs, keys and bearer secrets out of Git. [Producer setup](https://nitroui.zietec.dev/docs/self-host-nitro-cloud/#4-sign-in-and-connect-your-producers)

Look up the administrator's numeric GitHub ID with `gh api users/<admin-login> -q .id`. Set `ADMIN_GITHUB_IDS` to the comma-separated IDs. Existing viewers and publishers can sign in without this grant. For an existing installation, set this secret before deployment and remove `ADMIN_GITHUB_LOGINS`. The current HTTPS session cookie is `__Host-nc_session`. Earlier sessions require sign-in again.

### Add a member

Complete the owner's first sign-in before running the SQL so the installation has an organization. From the Cloudflare D1 console for this installation, run the statements below in order with the prospective member's verified numeric GitHub ID in place of each `<member-github-id>`. The statements insert no rows until an organization exists. Choose `viewer` for read-only access or `publisher` to also allow channel sync. The member can then sign in with GitHub.

```sql
INSERT INTO users (id, github_id, login, created_at)
SELECT 'usr_' || lower(hex(randomblob(8))), <member-github-id>, 'pending-member', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE EXISTS (SELECT 1 FROM organizations)
ON CONFLICT (github_id) DO NOTHING;

INSERT INTO memberships (org_id, user_id, role, created_at)
SELECT o.id, u.id, 'viewer', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (SELECT id FROM organizations ORDER BY created_at, id LIMIT 1) o
JOIN users u ON u.github_id = <member-github-id>
ON CONFLICT (org_id, user_id) DO NOTHING;
```

Nitro Cloud fills in the member's profile after their first authorized sign-in. Deleting their membership also revokes access through their existing dashboard sessions.

## Tests

```sh
pnpm --filter nitro-cloud test        # Miniflare: API Worker, D1, R2, cron, OTA sync against nitro-ota-server
pnpm --filter nitro-cloud typecheck
```
