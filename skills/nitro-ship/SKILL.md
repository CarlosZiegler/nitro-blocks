---
name: nitro-ship
description: Use when a NitroUI app needs a signed iOS or Android release built on the Mac and submitted to TestFlight or Google Play with nitro-ship, a signed OTA update or rollback, or release reports in Nitro Cloud; when the user mentions nitro-ship, nitro-ship.json, TestFlight, App Store Connect API keys, Play service accounts or upload keystores for a NitroUI app; or when a nitro-ship command (init, doctor, credentials, version, build, submit, release, update, devices, cloud, mcp) fails or needs its first-time store setup.
---

# Ship a NitroUI release

This is the short, standalone copy that `npx skills add` installs. The full skill ships with the CLI and matches its version. Read it first:

- in an app that depends on the CLI: `node_modules/nitro-blocks-ship/skills/nitro-ship/SKILL.md`, with `references/commands.md` and `references/first-release.md` beside it;
- in a checkout of [nitro-blocks](https://github.com/CarlosZiegler/nitro-blocks): `packages/nitro-blocks-ship/skills/nitro-ship/SKILL.md`.

`nitro-blocks-ship` is a private workspace package, not an npm release. An app in the nitro-blocks workspace adds it with `pnpm add -D 'nitro-blocks-ship@workspace:*'`. Run `pnpm exec nitro-ship --help` from the app directory for the commands of the installed version.

If neither copy is available, follow these rules from it:

1. Releases run on this Mac with its Xcode or Gradle. There is no hosted build service. `nitro-ship init` writes `nitro-ship.json`; `nitro-ship doctor --platform ios|android` must pass before a release.
2. Secrets are references only (`keychain`, `op`, `env` or `file` outside the repo). The person imports keys with `nitro-ship credentials --platform <p>` in their own terminal. Never open key files or print secrets.
3. Dry-run first: `build`, `submit`, `release` and `update` take `--dry-run`. Use `--json` when you parse the result and check both the exit code and `ok`.
4. Run the real `release`, or an `update` without `--dry-run`, only after the person approves the plan. For an OTA rollback use `update --rollback <update-id>` or `--rollback embedded`.
5. Nitro Cloud reporting needs `cloud.url`, `cloud.projectId` and a `cloud.token` reference in `nitro-ship.json`; `NITRO_CLOUD_TOKEN` overrides it. Undelivered reports wait in `.nitro-ship/cloud-outbox`. Check results with `nitro-ship cloud builds list`, `submissions list`, `updates list` and `health get`. Use the `nitro-cloud` skill to set up projects and tokens.

Guides: [Publish your app](https://nitroblocks.dev/docs/publish-your-app/) · [Ship a JavaScript update](https://nitroblocks.dev/docs/ota-updates/) · [Nitro Cloud for agents](https://nitroblocks.dev/docs/nitro-cloud-agents/)
