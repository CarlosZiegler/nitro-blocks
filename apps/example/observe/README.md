# Report to Nitro Cloud from the example app

From `apps/example`, copy `nitro-cloud.local.json.example` to
`nitro-cloud.local.json` and fill in the values for your installation.
Git ignores the local file. Set `NITRO_EXAMPLE_CLOUD_CONFIG` to an absolute path
to use a private file elsewhere.

- `cloud` connects Nitro Ship to a Cloud project for build and submission
  reporting. Use a scoped reporting token. Store a token reference in
  `cloud.token`, such as `{ "keychain": { "service": "nitro-ship.cloud",
  "account": "example" } }`, or inject the token via `NITRO_CLOUD_TOKEN`.
- `observe` connects the Release app to Cloud. Set the HTTPS endpoint and the
  ingest key for each platform you plan to build. Use `requireConsent: true`
  to collect only after a user opts in under **Theme lab → Diagnostics**.
  Users can also withdraw consent there.

The equivalent environment variables override individual file values.

| Variable | Local file field |
| --- | --- |
| `NITRO_EXAMPLE_CLOUD_URL` | `cloud.url` |
| `NITRO_EXAMPLE_CLOUD_PROJECT_ID` | `cloud.projectId` |
| `NITRO_EXAMPLE_CLOUD_TOKEN_REF` | `cloud.token` as a JSON reference |
| `NITRO_OBSERVE_ENDPOINT` | `observe.endpoint` |
| `NITRO_OBSERVE_IOS_INGEST_KEY` | `observe.ingestKeys.ios` |
| `NITRO_OBSERVE_ANDROID_INGEST_KEY` | `observe.ingestKeys.android` |
| `NITRO_OBSERVE_REQUIRE_CONSENT` | `observe.requireConsent`, `true` or `false`; defaults to `true` |

Use the example's `pnpm ship` command to apply the local Cloud settings to
Nitro Ship. The `ship:doctor`, `ship:ios`, `ship:android` and `ship:dry`
scripts also load them. For example, `pnpm ship build --platform ios` builds an
IPA and reports the attempt if Cloud is configured. `pnpm exec nitro-ship`
reads the standard `nitro-ship.json` directly.

Xcode and Gradle both run [resource.ts](resource.ts) for Release. It writes
`nitro-observe.json` at the iOS bundle root or in Android `assets/`. If the
endpoint or the current platform's ingest key is missing, it removes any
stale copy and observation stays disabled. iOS Debug also removes the resource.

For local proofs, the following pairs take precedence and only accept the
platform's loopback alias. They write `testOnlyLoopback: true` and
`requireConsent: false`.

- iOS simulator Release builds use the Xcode build settings
  `NITRO_OBSERVE_TEST_ENDPOINT=http://127.0.0.1:<port>` and
  `NITRO_OBSERVE_TEST_KEY=nik_…`.
- Android emulator Release builds use `NITRO_OBSERVE_ANDROID_TEST_ENDPOINT=http://10.0.2.2:<port>`
  and `NITRO_OBSERVE_ANDROID_TEST_KEY=nik_…`. Plain HTTP also needs a cleartext
  network policy such as the OTA proof's manifest overlay.

See the [package README](../../../packages/nitro-blocks-observe/README.md) for the
event model, queue and upload rules.
