---
name: nitro-ship
description: Build, submit and publish NitroUI app releases with nitro-ship, including signed OTA updates and Nitro Cloud reporting.
---

# Ship a NitroUI release

Run `nitro-ship --help` from the app directory. Use the installed workspace binary, for example `pnpm exec nitro-ship`. Use `--json` in scripts and check both the exit code and `ok`.

1. Select the app, platform and profile. Run `nitro-ship init` if setup is missing, then `nitro-ship doctor --platform ios` or `--platform android`. Resolve the credential and native tool checks before shipping.
2. Add `cloud.url`, `cloud.projectId` and `cloud.token` to `nitro-ship.json`. Use a token reference from Keychain, 1Password, an environment variable or an external private file. The project token needs `builds:write` for builds and submissions and `updates:write` for OTA reports. `NITRO_CLOUD_TOKEN` overrides the reference. Keep store and signing credentials in their own references.
3. Releases run on this machine: `build`, `submit`, `release` and `update` are local commands that use this Mac's Xcode or Gradle and the credential references in `nitro-ship.json`.
4. Use `nitro-ship build --platform ios --dry-run --json` to inspect the plan. Run without `--dry-run` to build. Use `submit --platform ios` for an existing local artifact or `release --platform ios` for the combined run. Substitute `android` for Play and select the intended `--track`.
5. Use `nitro-ship update --platform ios --channel staging --rollout 5 --dry-run --json` for an OTA compatibility check. Publish without `--dry-run` after confirming the app, runtime, channel and rollout. For rollback, use `update --rollback <update-id>` or `--rollback embedded` with the correct runtime inputs.
6. Check results with a project read credential through `nitro-ship cloud builds list`, `submissions list`, `updates list` and `health get`. A Cloud outage queues reports in `.nitro-ship/cloud-outbox` for the next run. Check the store separately for review and distribution status.

See the platform release guides. [Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/) · [Ship a JavaScript update](https://nitroui.zietec.dev/docs/ota-updates/)
