# nitro-ship: spec

A local, EAS-style CLI for NitroUI apps: build a signed iOS or Android release on this Mac and submit it to TestFlight or Google Play, with one config file and no manual Xcode or Play Console steps. Nothing runs on a server; secrets never enter the repo.

## Commands (`nitro-ship <command>`, run in an app dir with `nitro-ship.json`)

| Command | Does |
|---|---|
| `init` | Writes `nitro-ship.json` from the app (reads the Xcode project's bundle id, scheme, team, version; the Gradle applicationId, versionName). Profiles `development` (simulator), `preview` (internal), `production` (store). |
| `doctor [--platform]` | Checks tools (node, xcodebuild + selected Xcode, `asc`, `nitro-ui`, java/gradle, bundletool, `op` if used), config, signing identity, secrets present (never their values), store access (`asc auth status --validate`, Play API token). Each failed check prints its fix. Exit 1 on any failure. |
| `credentials --platform ios|android` | iOS: store the App Store Connect API key (.p8) in the Keychain or point at 1Password, then `asc` creates or reuses the distribution certificate and App Store profile (or rely on Xcode automatic signing with `-allowProvisioningUpdates`). Android: generate (`keytool`) or import an upload keystore and its passwords into the Keychain; store the Play service-account JSON ref. |
| `version [--set x.y.z] [--build N]` | Shows or sets marketing version / build number in the native projects (`agvtool` or the pbxproj build settings; Gradle versionName/versionCode). |
| `build --platform ios|android --profile <name> [--dry-run]` | `nitro-ui bundle --release` for the platform, then the native release build. iOS: `xcodebuild archive` + `-exportArchive` with a generated ExportOptions.plist → .ipa. Android: `./gradlew :app:bundleRelease` with signing injected through Gradle properties/env (never written to tracked files) → .aab, verified with `bundletool`. Build number from `nextBuildNumber` when autoIncrement. |
| `submit --platform ios\|android --profile <name> [--path <artifact>] [--dry-run] [--skip-wait]` | iOS: `asc` uploads the .ipa, waits for processing, adds it to the TestFlight groups, prints the App Store Connect URL. `--skip-wait` uploads and leaves processing and group assignment for later. Android: Play Developer API v3 (`androidpublisher`): edits.insert → bundles.upload → tracks.update (track from config) → edits.commit, with a service-account OAuth token (JWT signed with the JSON's key, `node:crypto`, no Google SDK). |
| `release --platform ios\|android\|all --profile <name> [--skip-wait]` | Build and then submit. `--skip-wait` applies to the iOS submission. |

Global flags: `--profile` (default `production`), `--dry-run` (print every external command with secrets masked; run nothing), `--yes`, `--verbose`, `--json` (machine-readable result).

## Layout

```
packages/nitro-blocks-ship/
  bin/nitro-ship.js           CLI entry point
  src/core/types.ts           the shared contract between the CLI and the platform providers
  src/core/**                 config load/validate/merge (profile over top-level), context, runner (spawn, live output, redaction, dry-run), secrets (Keychain via `security`, 1Password via `op read`, env, file), logger, JSON output, version helpers shared by both platforms
  src/cli.ts, src/index.ts    arg parsing (node:util parseArgs), the init/doctor/credentials/version/build/submit/release commands, the provider registry
  src/ios/**                  `export const iosProvider: PlatformProvider`
  src/android/**              `export const androidProvider: PlatformProvider`
  src/cloud/**, src/ota/**    Nitro Cloud and over-the-air update commands
  test/core/**, test/ios/**, test/android/**  tests per area
  README.md                   usage, config reference, credentials guide; platform details in docs/ios.md and docs/android.md
```

## Rules
- TypeScript run by Node 24+ type stripping (erasable syntax only, `.ts` import specifiers). Tests with `bun test` like the rest of the repo. No build step.
- Zero or minimal dependencies: prefer node:* built-ins. Any dependency must be published > 2 days ago, pinned exactly.
- Every external command through `Runner`; tests use a fake runner and assert the exact argv; no test calls real xcodebuild, asc, gradle, op, security or the network.
- Secrets: never in argv, never printed, never written inside the repo. Pass via stdin, env of the child, or a 0600 file inside `ctx.workDir` deleted at the end (`--dry-run` masks them).
- English, small files, one responsibility each, typed errors with an actionable message.
