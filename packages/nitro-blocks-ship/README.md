# nitro-blocks-ship

Build and submit NitroUI releases to TestFlight from macOS and to Google Play from macOS or Linux. Run the CLI from the app directory. It uses version settings in the native projects and keeps credential values out of the config.

## Install

Use Node 24 or later and install the app's NitroUI dependencies. In this workspace, run the CLI directly from the app directory.

```sh
node ../../packages/nitro-blocks-ship/bin/nitro-ship.js --help
```

To add it as a workspace dev dependency, run `pnpm --filter <app-package> add -D 'nitro-blocks-ship@workspace:*'` from the workspace root. Then run `pnpm exec nitro-ship` from the app directory. The package is private and runs TypeScript directly with Node.

The iOS provider uses Xcode and [asc](https://github.com/rorkai/App-Store-Connect-CLI). The Android provider uses the app's Gradle wrapper, its required JDK and Android SDK, and [bundletool](https://developer.android.com/tools/bundletool). Install the 1Password CLI if you use `op://` references.

## TestFlight in four commands

Create the app record and a TestFlight group in App Store Connect and get the API key described below. Run the first command, then add `ios.teamId` and `ios.appStoreConnect.apiKey` to the generated `nitro-ship.json` before running the other three commands. Enable automatic distribution for internal groups in TestFlight. Use `ios.appStoreConnect.testflightGroups` to assign builds to external groups.

```sh
pnpm exec nitro-ship init
pnpm exec nitro-ship credentials --platform ios
pnpm exec nitro-ship doctor --platform ios
pnpm exec nitro-ship release --platform ios --profile production
```

For the workspace example, follow the [TestFlight first-run guide](docs/testflight-first-run.md).

Use `--dry-run` with `build`, `submit`, or `release` to preview the commands. The plan shows the executable, argv and working directory. It masks secret values, stdin and command-specific environment values. Store-derived values in a dry run are placeholders. `update --dry-run` still compiles the app bytecode in a scratch directory so it can compare the Static Hermes framework id, then deletes that directory. It does not upload or write the build registry. `--json` writes one result to stdout and sends progress and child output to stderr. `doctor` exits 1 if any check fails.

Use `--config <path>` to read a different config file, such as a private, git-ignored override with your own account identifiers, while keeping the app directory as the root of native project paths. The file path can be absolute or relative to the app directory. `init`, `credentials --platform android`, and `version` with `--set` or `--build` require the default config path.

`build` records the successful artifact per profile and platform in `.nitro-ship/artifacts/`. Add `.nitro-ship/` to your app's ignore rules. `submit` uses that record when called without `--path`. With `--path` it inspects the supplied IPA or AAB and checks the app identifier before submitting. `release --platform all` completes both builds before either submission.

Use `--skip-wait` with `submit` or `release` to upload the iOS IPA without waiting for processing or assigning TestFlight groups. The flag applies only to iOS.

`version` shows the marketing version and build number from each configured native project. `version --set 1.2.3 --build 42` updates the native settings and synchronizes the marketing version in `nitro-ship.json`. Init and version support literal build settings in an Xcode app target and literal Android `defaultConfig` values in Groovy or Kotlin DSL. Xcode version reads support project-level build setting inheritance and a workspace with one project. Configurations that compute values in an xcconfig or Gradle expression need to be updated at their source.

## Releasing is a local command

`build`, `submit`, `release` and `update` run on the machine where you call them, with the credentials in that machine's Keychain, 1Password or environment. There is no hosted build service: a release is a command you run.

```sh
pnpm exec nitro-ship release --platform all --profile production
pnpm exec nitro-ship update --platform all --channel staging --rollout 50
```

## Signing, devices and Play rollouts

- `credentials --platform ios` also audits signing with read-only App Store Connect calls: distribution certificates, the app's portal profiles and enabled ad hoc devices, with a warning for anything that expires within 30 days or can no longer sign. `--repair` lists stale profiles of the bundle ID and `--repair --yes` deletes them. Certificates are never revoked. Xcode automatic signing creates the certificate and profiles an archive needs. See [docs/ios.md](docs/ios.md#signing-assets-and-ad-hoc-devices).
- `devices` lists registered iOS devices. `devices add --name <name> --udid <udid>` registers one, and `devices add --via-url` prints a URL and QR code that registers the phone that opens it. The next internal build includes it.
- `build --platform android` writes the AAB and a universal APK signed with the upload key, for emulators and internal testers.
- `submit --platform android --track production --rollout 10` stages a Play release. `android.play.rollout` and `android.play.changesNotSentForReview` set the defaults. See [docs/android.md](docs/android.md#build-and-publish).

## nitro-ship vs EAS

nitro-ship covers EAS Build (local), EAS Submit, the credentials EAS manages and EAS Update on your own Mac, without a hosted service. It uses App Store Connect API keys only and does not sign in with an Apple ID: that sign-in goes through Apple's private web endpoints with two-factor prompts, while a team API key is scoped, revocable and works unattended. The full matrix is on [nitro-ship vs EAS](https://nitroui.zietec.dev/docs/nitro-ship-vs-eas/).

Not built yet, roughly in order of cost: Play rollout promotion and halting from the CLI (small), store metadata and screenshots through `asc` (medium), and hosted install pages with QR codes and build history in Nitro Cloud (medium, in progress). The APNs push key stays a one-time portal step because Apple's API cannot create keys.

## Agent skill

The package ships an agent skill, `skills/nitro-ship`, and a docs index, `llms.txt`. The skill tells a coding agent how to run the release loop (init, credentials, doctor, version, dry-run, release), keep secrets as references, and which store and console steps to leave to you. Its usage text is checked against the CLI by the package tests.

Link it from the installed package so it updates with the CLI. From the directory that holds `node_modules/nitro-blocks-ship`:

```sh
mkdir -p .agents/skills .claude/skills
ln -s ../../node_modules/nitro-blocks-ship/skills/nitro-ship .agents/skills/nitro-ship
ln -s ../../.agents/skills/nitro-ship .claude/skills/nitro-ship
```

`.agents/skills` is read by Codex and other agents that follow the shared skills layout, and `.claude/skills` by Claude Code. For an app in a workspace folder such as `apps/mobile`, create the links at the repository root and point them at `../../apps/mobile/node_modules/nitro-blocks-ship/skills/nitro-ship`. Commit the links, not a copy.

The step-by-step console guide for a first release is [Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/).

Use `nitro-ship update` to publish a signed JavaScript update for a recorded release. See [Ship a JavaScript update](https://nitroui.zietec.dev/docs/ota-updates/).

## Report to Nitro Cloud

Add a `cloud` block to send every build attempt, store submission and OTA publication to a self-hosted [Nitro Cloud](https://nitroui.zietec.dev/docs/nitro-cloud/):

```json
"cloud": {
  "url": "https://cloud.example.com",
  "projectId": "prj_…",
  "token": { "keychain": { "service": "nitro-ship.cloud", "account": "prj_…" } }
}
```

`NITRO_CLOUD_TOKEN` overrides `cloud.token` for a single shell or script. Each build gets a UUIDv7 before it starts, so failed builds and builds that share a runtime fingerprint stay separate records. Reports carry the commit and its committer date (for the commit-to-testers lead time), phases, runtime descriptor, embedded HBC digest and a redacted error line with the last 16 KiB of its output. Local paths, e-mail addresses and tokens are removed before anything leaves the Mac. A report that cannot be delivered waits in `.nitro-ship/cloud-outbox` and is sent on the next run. A Cloud outage never fails a build, submit or update. Set `"uploadArtifacts": true` to keep the IPA or AAB in the Cloud's private R2 bucket (up to 95 MB). Set `NITRO_CLOUD_DISABLED=1` to skip reporting for one run.

With `cloud` configured, every store build and every OTA update also sends a source map for its Hermes bytecode, so Nitro Cloud can show JavaScript crashes as TypeScript files, lines and functions. nitro-ship sets `NITRO_UI_SOURCE_MAP_DIR` for the native build; the NitroUI release bundler keeps hermesc's bytecode map and the Rolldown map there (the bytecode itself is unchanged, and no map goes into the app). nitro-ship composes them into one map keyed by the bytecode SHA-256, with project-relative paths and without source code, and uploads it with the build or update report. A build whose bundler keeps no map is reported as before, with a warning that its JavaScript crashes stay unsymbolicated.

Use `nitro-ship cloud --help` to manage projects, apps, OTA configuration and tokens or inspect release health. Run `nitro-ship mcp --config /path/to/nitro-ship.json` from an MCP client for the same tools over stdio. The proxy uses the configured secret reference. [Nitro Cloud for agents](https://nitroui.zietec.dev/docs/nitro-cloud-agents/)

## Credentials to create once

- **App Store Connect API key**. In Users and Access → Integrations, create a team API key with the access needed for the app, TestFlight, and provisioning if you use Xcode automatic signing. Save the downloaded `.p8` privately. Use `ios.appStoreConnect.apiKey.keyId`, `issuerId` and `privateKey` in the config. Individual keys use a `keyId` and `privateKey` and cannot call Apple's provisioning endpoints. [Apple API key guide](https://developer.apple.com/documentation/AppStoreConnectAPI/creating-api-keys-for-app-store-connect-api)
- **Play service account**. Enable Google Play Android Developer API in a Google Cloud project, create a service account, and give it access to the app and the release track in Play Console. Store the service account JSON securely and reference it at `android.play.serviceAccount`. Set `android.play.track` to the target track, such as `internal`. [Google Play API setup](https://developers.google.com/android-publisher/getting_started)
- **Android upload keystore**. Generate or import the upload key through `nitro-ship credentials --platform android`. Keep a secure backup of the keystore and retain the same registered upload key for subsequent releases. For a new Play app, set up Play App Signing and register the upload key when creating the first release. Set the keystore reference, alias and password references under `android.keystore`. [Android app signing guide](https://developer.android.com/studio/publish/app-signing)

Use a macOS Keychain service/account pair, a 1Password reference, an existing process environment variable, or a file outside the repository. File writes use mode `0600`. Keychain writes use `security -i` and send the command through stdin. Nitro Ship stores multiline and non-ASCII text in a printable encoding so `security -w` can read it back without losing bytes. Use a file or 1Password reference for values that exceed the Keychain CLI's roughly 4 KiB command line limit. For a multiline credential imported by another tool, use the original file or replace the item through Nitro Ship so the encoding is unambiguous. [Apple SecurityTool source](https://github.com/apple-oss-distributions/SecurityTool/blob/main/security.c)

## Configuration reference

`nitro-ship.json` lives at the app root. Profile fields override matching top-level platform fields. Nested values such as `appStoreConnect`, `keystore`, and arrays are replaced as a unit. The default profile is `production`. New configs include `development` (simulator), `preview` (internal), and `production` (store). Store profiles auto-increment by default.

The declarations below are generated from [the shared contract](src/core/types.ts).

<!-- BEGIN CONFIG REFERENCE -->
```ts
export type SecretRef =
  | { keychain: { service: string; account: string } } // macOS Keychain (`security`)
  | { op: string } // 1Password reference, `op://vault/item/field`
  | { env: string } // a process environment variable
  | { file: string }; // a file path, e.g. a .p8 or a service-account JSON outside the repo

export type PlayTrack = "internal" | "alpha" | "beta" | "production";

export interface IosConfig {
  /** Path to the .xcodeproj or .xcworkspace, relative to the app root. */
  project: string;
  scheme: string;
  bundleIdentifier: string;
  /** Apple Developer Team ID; falls back to the project's DEVELOPMENT_TEAM. */
  teamId?: string;
  /** Xcode configuration for store builds (default "Release"). */
  configuration?: string;
  appStoreConnect?: {
    /** Numeric App Store Connect app id; looked up by bundle id when absent. */
    appId?: string;
    /** App Store Connect API key used by `asc`: key id, issuer id (absent for individual keys) and the .p8. */
    apiKey?: { keyId: string; issuerId?: string; privateKey: SecretRef };
    /** External TestFlight groups a submitted build is added to. */
    testflightGroups?: string[];
  };
}

export interface AndroidConfig {
  /** The Gradle project directory, relative to the app root (contains gradlew). */
  projectDir: string;
  /** Gradle module that produces the app (default "app"). */
  module?: string;
  applicationId: string;
  keystore?: {
    path: SecretRef; // the .jks/.keystore file
    storePassword: SecretRef;
    keyAlias: string;
    keyPassword: SecretRef;
  };
  play?: {
    serviceAccount: SecretRef; // Google service-account JSON with Play Console access
    /** Default `internal`. Production needs a `store` profile and this set to `production`. */
    track?: PlayTrack;
    /** `draft` (default) waits in Play Console; `completed` releases to the whole track. */
    releaseStatus?: "draft" | "completed";
    /** Staged rollout percentage from 1 to 100 for beta or production. Below 100 the release is `inProgress`. Not combined with `releaseStatus`. */
    rollout?: number;
    /** Commit without sending the changes for review; send them later in Play Console. */
    changesNotSentForReview?: boolean;
  };
}

export interface Profile {
  /** `store`: signed for TestFlight / Play; `internal`: ad-hoc / internal sharing; `simulator`: local only. */
  distribution: "store" | "internal" | "simulator";
  /** Increment the build number from the store's latest build before building. Default true for `store`. */
  autoIncrement?: boolean;
  /** Extra environment for the JS bundle and native build (non-secret values only). */
  env?: Record<string, string>;
  ios?: Partial<IosConfig>;
  android?: Partial<AndroidConfig>;
}

/** Optional update server settings. The signing seed is never stored here. */
export interface OtaConfig {
  /** Update server origin, for example "https://ota.example.com". */
  server?: string;
  /** Signing key id. The private seed stays in the Keychain or a key file outside the repository. */
  keyId?: string;
  /** App entry relative to the app root. Defaults to app.json `entry` or src/index.tsx. */
  entry?: string;
  /** Days until a published manifest expires. Default 90. */
  expiresInDays?: number;
}

/** Optional Nitro Cloud reporting. Reports never fail a build when the Cloud is unreachable. */
export interface CloudConfig {
  /** Nitro Cloud origin, for example "https://cloud.example.com". */
  url: string;
  /** The project ID for reports and the default for management commands. */
  projectId?: string;
  /** API token. NITRO_CLOUD_TOKEN wins when set. Use a Keychain, 1Password, env or file reference. */
  token?: SecretRef;
  /** Upload the IPA/AAB to the Cloud's private artifact storage (up to 95 MB). Default false. */
  uploadArtifacts?: boolean;
}

/** `nitro-ship.json` next to the app (like eas.json). */
export interface ShipConfig {
  $schema?: string;
  app: {
    name: string;
    /** Marketing version, e.g. "1.0.0" (CFBundleShortVersionString / versionName). */
    version: string;
  };
  ios?: IosConfig;
  android?: AndroidConfig;
  /** Over-the-air JavaScript updates. Absent until you publish an update. */
  ota?: OtaConfig;
  /** Nitro Cloud reporting. Absent means no reporting. */
  cloud?: CloudConfig;
  profiles: Record<string, Profile>;
}
```
<!-- END CONFIG REFERENCE -->
