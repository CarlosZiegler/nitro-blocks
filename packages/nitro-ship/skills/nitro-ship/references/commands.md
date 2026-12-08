# Commands

The usage text below is `usage` from `src/core/args.ts`; the package tests fail when the two differ.

<!-- BEGIN USAGE -->
```text
nitro-ship <command> [options]

  cloud <resource> <action> [--json] (see cloud --help)
  mcp [--config <path> | --url <origin>]
  init [--force]
  doctor [--platform ios|android]
  credentials --platform ios|android [--repair [--yes]]
  version [--set x.y.z] [--build N]
  build --platform ios|android
  submit --platform ios|android [--path <artifact>] [--skip-wait] [--track <name>] [--rollout <pct>]
  release --platform ios|android|all [--skip-wait] [--track <name>] [--rollout <pct>]
  update --platform ios|android|all --channel <name> --rollout <pct> [--dry-run]
  devices [list|add] [--name <name> --udid <udid> | --via-url [--listen <addr>] [--public-url <url>]]

Credential options
  --repair           iOS: list stale or invalid provisioning profiles for the app; with --yes, delete them

Submission options
  --skip-wait        Upload to App Store Connect without waiting for processing or assigning TestFlight groups
  --track <name>     Android: internal, alpha, beta or production (else android.play.track, else internal).
                     production needs a store profile
  --rollout <pct>    Android: staged rollout percentage from 1 to 100 on beta or production

Device options (iOS ad hoc)
  --name <name>      Device name for devices add
  --udid <udid>      Device UDID for devices add
  --via-url          Serve a registration page and QR code; the device installs a profile that reports its UDID
  --listen <addr>    host:port for the --via-url server (default: this Mac's LAN address, port 8080)
  --public-url <url> URL the device can reach when --via-url runs behind a tunnel

Update options
  --channel <name>   Channel to publish, for example production
  --rollout <pct>    Cohort percentage, an integer from 0 to 100
  --server <origin>  Update server origin (else ota.server or NITRO_OTA_SERVER)
  --key-id <id>      Signing key id (else ota.keyId). A dry run does not need a key
  --entry <path>     App entry, relative to the app root
  --fingerprint <hex> Publish for one recorded store-build fingerprint
  --descriptor <path> Runtime descriptor JSON from the store build
  --bytecode <path>  Store Hermes bytecode, for an embedded rollback
  --rollback <to>    embedded, or the update id to roll back to
  --expires-in <days> Manifest lifetime from 1 to 3650 (default 90)
  --message <text>  Short release summary
  --changelog <file> Read release notes from a UTF-8 text file
  --changelog-from-git Generate scoped release notes and include the source commit
  --critical        Mark the update as critical in signed metadata

Global options
  --profile <name>   Defaults to production
  --config <path>    Read a different config file, relative to the app directory or absolute
                     Unavailable for init, Android credentials, and version with --set or --build
  --dry-run          Print the plan without executing commands or writing project files
  --yes              Use non-interactive credential setup; confirms credentials --repair deletions
  --verbose          Show commands as they run
  --json             Write a JSON result to stdout
  --help, -h         Show usage
```
<!-- END USAGE -->

`credentials`, `build`, `submit`, `release` and `update` require `--platform`. `devices` is iOS only and needs no `--platform`. `--platform all` is accepted by `release`, which completes both builds before either submission, and by `update`, which publishes each platform's recorded store build.

## cloud

Manages Nitro Cloud through its versioned API. Use `cloud --help` to discover resource actions, `--project` to override the configured default and `--json` for script output. Provide `--save-token` with a new private path to create a credential without printing it.

## mcp

Proxies Nitro Cloud's remote MCP tools through stdio. Use an absolute `--config` path to resolve the Cloud origin and its existing token reference. [Client setup](https://nitroui.zietec.dev/docs/nitro-cloud-agents/)

## init

Reads the Xcode project (bundle ID, scheme, team, version) and the Gradle project (`applicationId`, `versionName`) and writes `nitro-ship.json` with the profiles `development` (`simulator`), `preview` (`internal`) and `production` (`store`). `--force` replaces an existing file. `--dry-run` prints the config without writing it. Source: `src/core/init.ts`.

## doctor

Checks Node 24+, the app-local `nitro-ui` executable, the config and the profile, then each configured platform (or the one in `--platform`). On iOS: the selected Xcode, the Xcode version, the NitroUI CLI, the project and scheme, the Apple Developer team, distribution signing, the `asc` CLI, the App Store Connect key reference, and App Store Connect access over the network (`asc auth status --validate` and an app lookup). On Android: the Gradle module, the SDK and NDK, the keystore, the Play service account and a Play OAuth token. Every failed check prints a fix. Exit code 1 when any check fails. `--dry-run` skips the network checks. Sources: `src/core/doctor.ts`, `src/ios/doctor.ts`, `src/android/doctor.ts`.

## credentials

- **iOS.** With `ios.appStoreConnect.apiKey` set to a Keychain reference that is still empty, it asks for the absolute path of the downloaded `.p8`, checks that it is an Apple EC P-256 key, and saves it in the Keychain. With a 1Password or file reference it only verifies that the key reads. Without `apiKey` it relies on an existing `asc` login. It needs a terminal: with `--yes` or without a TTY a missing Keychain entry is an error. Then it audits signing through the API with read-only calls: distribution certificates and their expiry, the portal provisioning profiles of the bundle ID (state, expiry, whether their certificate is still current) and the number of enabled ad hoc devices. Anything that expires within 30 days or can no longer sign is a warning; `--json` returns the report as `result.signing`. A profile whose certificate relationship the response does not fully list is `certificate: "unknown"` and is never deleted, and no profile is deleted unless the certificate list was complete and valid. Xcode-managed profiles are not listed by Apple's API, so an app signed only by Xcode automatic signing shows no portal profiles. `--repair` lists the stale profiles of this bundle ID; `--repair --yes` deletes them so automatic signing creates fresh ones. It never creates or revokes certificates. Individual API keys skip the audit. Sources: `src/ios/auth.ts`, `src/ios/signing.ts`.
- **Android.** Records the Play service-account reference (from `android.play.serviceAccount`, or the file in `NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE`) and sets up upload signing: it generates a new upload keystore and stores its path and passwords in the Keychain, or imports an existing one from `NITRO_SHIP_ANDROID_IMPORT_PATH`, `NITRO_SHIP_ANDROID_IMPORT_STORE_PASSWORD`, `NITRO_SHIP_ANDROID_IMPORT_KEY_PASSWORD` and optionally `NITRO_SHIP_ANDROID_IMPORT_KEY_ALIAS`. The person sets those variables in their own shell and clears them afterwards. Sources: `src/android/credentials.ts`, `docs/android.md`.

## version

Without options, prints the marketing version and build number of each configured native project. `--set x.y.z` and `--build N` write them to the Xcode build settings and Gradle `defaultConfig`, and `--set` also updates `app.version` in `nitro-ship.json`. Values computed in an xcconfig or a Gradle expression must be changed at their source. Source: `src/core/version.ts`.

## build

Runs the native release build for the profile; the JavaScript bundle is built inside it by NitroUI (the Xcode scheme's `nitro-ui bundle --xcode` phase on iOS, a Gradle task on Android). iOS archives and exports an IPA to `build/nitro-ship/ios-<version>-<build>.ipa` (`ios-internal-…` for an internal profile). Android runs Gradle's `bundleRelease` with the signing passwords in mode-0600 files of the private scratch directory (only their paths reach Gradle and bundletool), checks the AAB with bundletool, and saves it under `build/nitro-ship/` together with `<applicationId>-<versionCode>-universal.apk`, a universal APK signed with the upload key for internal sharing (`adb install`, emulators, direct download). Play-installed copies are signed with Play's app-signing key, so the two cannot update each other. A `store` profile auto-increments the build number from the store unless `autoIncrement` is `false`. The artifact is recorded in `.nitro-ship/artifacts/<profile>/<platform>.json`. Sources: `src/core/commands.ts`, `src/ios/build.ts`, `src/android/build.ts`.

## submit

Submits the artifact recorded by the last `build` for the profile, or the one at `--path`, after checking its app identifier. iOS uploads with `asc`, waits for processing and adds the build to `ios.appStoreConnect.testflightGroups` (external groups); `--skip-wait` only uploads. Android creates a Play edit, uploads the bundle, writes a release to the track and commits the edit. The track is `--track`, else `android.play.track`, else `internal`; production needs a `store` profile and an explicit production track, and is checked before anything is built. `android.play.releaseStatus` (default `draft`) and `android.play.rollout` apply only to the configured track, so a `--track` naming another track starts from `draft`. `--rollout <pct>` or `android.play.rollout` stages the release on beta or production only: 1 to 99 writes an `inProgress` release with that user fraction, and 100 completes it. `android.play.changesNotSentForReview: true` commits without sending the changes for review. A Play app that is still a draft accepts only `draft` releases. A `simulator` profile can't be submitted.

## release

`build` then `submit`. `--platform all` builds iOS and Android before submitting either. `--skip-wait` applies to the iOS submission; `--track` and `--rollout` apply to the Android submission.

## update

Publishes a JavaScript-only update for installs of a previously recorded store build. It rebuilds the app bytecode with the same static-framework split as the store build (`splitStaticFramework` plus hermesc, not a new native framework) and refuses to upload when `frameworkId`, `hbcVersion`, the runtime fingerprint, or a referenced asset that is missing from the store binary would change. `--dry-run` compiles into a scratch directory and deletes it. It does not upload, promote, or write `.nitro-ship/ota-registry/`.

A real publish reads the signing seed from `NITRO_OTA_KEY_FILE` or the macOS Keychain (`service` `nitro-ota`, account `<appId>.<keyId>`), uploads the bytecode by sha256, uploads the signed envelope, then promotes the channel with `If-Match`. The admin token is `NITRO_OTA_ADMIN_TOKEN`. The server origin is `--server`, `ota.server`, or `NITRO_OTA_SERVER`. `--rollout 0` publishes a release that serves nobody. Raising the percentage publishes a new sequence that reuses the blob. `--rollback embedded` points at the store bytecode. `--rollback <update id>` points at an update already on the channel. `--fingerprint` selects an older recorded build so installs of that binary stay addressable. Sources: `src/ota/update.ts`, `src/ota/registry.ts`, `src/ota/bundle.ts`, `src/ota/client.ts`.

## devices

Ad hoc devices for iOS internal builds. `devices` (or `devices list`) prints the devices registered in the Apple Developer account and how many are enabled; Apple allows 100 per device class each membership year. `devices add --name <name> --udid <udid>` registers one device. `devices add --via-url` lets asc serve a registration page and print its URL and QR code: the tester opens it on the iPhone, installs the profile that reports the UDID, and asc registers the device. The page must be reachable from the phone: by default nitro-ship listens on the Mac's LAN address, port 8080 (a wildcard or loopback `--listen` host becomes that address), so the phone must share the Mac's network; otherwise pass `--public-url https://…` with a tunnel that forwards to the `--listen` address. The command exits non-zero when the session ends with no registered device. After registering, build an internal profile (`build --platform ios --profile preview`): Xcode automatic signing adds the registered devices to the ad hoc profile during export. Registration uses a device slot, so ask the person first. Source: `src/ios/devices.ts`.

## Configuration

The full `nitro-ship.json` schema is the "Configuration reference" in `README.md`, generated from `src/core/types.ts`. Profile fields override matching top-level platform fields; nested objects such as `appStoreConnect`, `keystore` and arrays are replaced as a unit. `profiles.<name>.env` passes non-secret values to the JavaScript bundle and the native build.
