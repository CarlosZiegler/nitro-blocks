# nitro-blocks-cloud-contract

To use the private schemas in a workspace package, run `pnpm add 'nitro-blocks-cloud-contract@workspace:*'`.

The versioned contract between Nitro Cloud and its producers: `nitro-blocks-ship` (builds, submissions, OTA publications) and `nitro-blocks-observe` (device events).

- `ids.ts`: client-born IDs are UUIDv7, so a retry reuses the same record. Cloud-born IDs carry a prefix (`prj_`, `nct_`, `nik_`, …).
- `reports.ts`: `buildReport` (one per build attempt, including failures before an artifact exists), `runtimeDescriptor`, `submissionReport` and `updateReport`. Schema version `reportSchemaVersion = 1`.
- `events.ts`: the device envelope (`eventSchemaVersion = 2`; the Cloud also accepts 1) and the event types `session_started`, `ota_offered`, `ota_staged`, `ota_executed`, `ota_ready`, `ota_rejected`, `ota_rolled_back`, `launch_fallback`, `launch_failed` and `crash`. Reasons are an enum, never free text. Schema 2 adds `device.model` and `crash`.
- `crashes.ts`: the crash report (kind, exception, scrubbed message, frames, the crashed bundle), the fatal kinds behind crash-free numbers, the message scrubber, the Hermes stack parser and the grouping key.
- `sourcemap.ts`: source map decoding, index-map flattening, composition of hermesc's bytecode map with the bundler's map, path relativizing and the upload body for `PUT /v1/projects/{projectId}/sourcemaps/{sha256}`.
- `privacy.ts`: retention (14 days of detail, 90 days of aggregates), the salted install hash and the log scrubber used before a log leaves the Mac.

The device context is limited to app id, platform, app version, build number, runtime fingerprint, channel, OS major/minor version, the hardware model identifier (`iPhone16,2`, `Pixel 7a`) and a random per-app install id. There is no name, account, e-mail, device name, locale, IP or advertising id. Crash messages are scrubbed by `scrubCrashMessage` on the device and again on the Cloud; frames carry base names, never paths.

```sh
pnpm --filter nitro-blocks-cloud-contract test
pnpm --filter nitro-blocks-cloud-contract typecheck
```

The `management` registry describes Nitro Cloud's `/api/v1` methods, paths, scopes and input schemas. Use `ManagementInput` and `ManagementResult` with an operation name to type a client. These operations also back the Cloud MCP tools and Nitro Ship management CLI.
