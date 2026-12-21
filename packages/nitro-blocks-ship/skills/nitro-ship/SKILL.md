---
name: nitro-ship
description: Use when a NitroUI app needs a signed iOS or Android release built on the Mac and submitted to TestFlight or Google Play with nitro-ship, a signed OTA update or rollback, or release reports in Nitro Cloud; when the user mentions nitro-ship, nitro-ship.json, TestFlight, App Store Connect API keys, Play service accounts or upload keystores for a NitroUI app; or when a nitro-ship command (init, doctor, credentials, version, build, submit, release, update, devices, cloud, mcp) fails or needs its first-time store setup.
---

# Release a NitroUI app with nitro-ship

nitro-ship is a local EAS-style CLI. It builds a signed release on this Mac with Xcode or Gradle and submits it to TestFlight (through [asc](https://github.com/rorkai/App-Store-Connect-CLI)) or to a Google Play track (through the Play Developer API). Releasing is a command run on the developer's machine; there is no hosted build service. One `nitro-ship.json` at the app root holds the settings; credentials stay in the macOS Keychain, 1Password, the process environment or a file outside the repository, and the config only holds references to them.

## Read first

- `nitro-ship --help` prints the commands and flags of the installed version. [references/commands.md](references/commands.md) has the same text and what each command does.
- `README.md` in this package has the config reference, generated from `src/core/types.ts`. `docs/ios.md` and `docs/android.md` cover each platform's one-time setup and release details. `llms.txt` indexes them.
- A store's first-time setup (developer accounts, app records, API keys) is mostly the person's work in a browser: [references/first-release.md](references/first-release.md) splits it into the person's steps and yours.
- The public guide with the console screens step by step: https://nitroblocks.dev/docs/publish-your-app/.

`nitro-blocks-ship` is a private workspace package of the [nitro-blocks repository](https://github.com/CarlosZiegler/nitro-blocks), not an npm release. An app in that workspace adds it with `pnpm add -D 'nitro-blocks-ship@workspace:*'`. Run the CLI from the app directory with `pnpm exec nitro-ship <command>` or `bun run nitro-ship <command>`.

The Mac needs Node 24 or later, the app's NitroUI dependencies, full Xcode and [asc](https://github.com/rorkai/App-Store-Connect-CLI) 5.9.1 or later for iOS, and for Android a JDK the Gradle wrapper supports, the Android SDK and NDK, and bundletool. `doctor` reports what is missing. Ask before installing tools on the person's machine.

## The release loop

1. `nitro-ship init` writes `nitro-ship.json` from the native projects, with the profiles `development` (simulator), `preview` (internal) and `production` (store). It refuses to overwrite an existing file without `--force`. If the bundle ID or application ID it finds isn't the one the person wants to publish, stop and ask: changing it is a change to the native project, and the store records must use the same value.
2. The person finishes the store setup in [references/first-release.md](references/first-release.md) and gives you the non-secret IDs. You put them in `nitro-ship.json`, with a Keychain or 1Password **reference** for every secret.
3. The person runs `nitro-ship credentials --platform ios|android` in their own terminal. It prompts for a file path and writes the secret into the Keychain; you never see it.
4. `nitro-ship doctor --platform <p>` until every check passes. Each failed check prints its fix. Doctor exits 1 on any failure.
5. `nitro-ship version` to read, or `version --set 1.2.3 --build 42` to set, the marketing version and build number in the native projects.
6. `nitro-ship release --platform <p> --dry-run` and show the person the plan.
7. The real `nitro-ship release --platform <p>` only after the person says go: it uploads a build to Apple or Google.

## OTA release notes

Use `update --message <text> --changelog <file>` for editorial notes. To group Git commits since the last non-rollback publish for the target runtime on that channel, use `update --changelog-from-git` without `--changelog` or `--rollback`. Pass `--critical` when the signed update should keep its prompt visible. The metadata budget is 8 KiB. Use `--dry-run --json` to inspect supplied notes in `releaseNotes` before contacting the server. Integrate the banner, sheet and status row with the [native update UI guide](https://nitroblocks.dev/docs/ota-update-ui/).

## Nitro Cloud reporting

With a `cloud` block in `nitro-ship.json` (`url`, `projectId` and a `token` SecretRef), every build, submission and OTA publication is reported to a self-hosted [Nitro Cloud](https://nitroblocks.dev/docs/nitro-cloud/). `NITRO_CLOUD_TOKEN` overrides `cloud.token`. The project token needs `builds:write` for builds and submissions and `updates:write` for OTA publications. A Cloud outage never fails a release: undelivered reports wait in `.nitro-ship/cloud-outbox` and go out on the next run. Read results with a `read` token through `nitro-ship cloud builds list`, `submissions list`, `updates list` and `health get`, or run `nitro-ship mcp --config <absolute path>` for the same tools over stdio. The store's review and distribution status is checked in the store console. Setting up projects, apps and tokens is the [Nitro Cloud agent guide](https://nitroblocks.dev/docs/nitro-cloud-agents/).

## Rules

- **Dry-run first.** `--dry-run` works with `build`, `submit`, `release` and `update`. It prints every external command with secrets masked and runs nothing. `update --dry-run` compiles the app bytecode in a scratch directory, compares it with the recorded store build, and deletes the scratch directory.
- **Use `--json` when you parse the result.** stdout gets one JSON object: `{ ok, command, result, plan? }`, or `{ ok: false, command, code, error }` for errors. The `ShipError` codes are `USAGE`, `CONFIG`, `PROJECT`, `COMMAND`, `SECRET`, `ARTIFACT`, `PROVIDER`, `OTA`, `PLAY_TRACK`, and `PLAY_ROLLOUT`. Other errors use `UNEXPECTED`. Progress and child output go to stderr.
- **Secrets are references.** `privateKey`, `keystore.path`, the keystore passwords and `play.serviceAccount` are a `SecretRef`: `{ "keychain": { "service", "account" } }`, `{ "op": "op://vault/item/field" }`, `{ "env": "NAME" }` or `{ "file": "/absolute/path/outside/the/repo" }`. Never put a key, password or service-account JSON in `nitro-ship.json`, a command line, a commit or your reply.
- **Never read secrets yourself.** Don't open `.p8`, `.jks` or service-account files, don't list the person's folders to find them, don't run `security find-generic-password -w` or `op read`, and don't print environment variables that hold them. When asked to "just read the key", explain that `credentials` imports it in their terminal instead. `doctor` checks that a secret exists without printing it.
- **Keep build output out of git.** Add `/.nitro-ship/` (artifact records) and `/build/nitro-ship/` (IPAs and AABs) to the app's `.gitignore`.
- **One release at a time per app and version.** Two concurrent iOS builds can read the same next build number from App Store Connect, and Google allows one open edit per app.
- **Don't route around a failing doctor check.** Fix what it names, or hand it to the person when it is theirs (below).
- **Public config only.** Team ID, Key ID, Issuer ID, bundle ID and application ID aren't secrets, but they identify the person's account: don't copy them into docs, examples, issues or other projects.

## What the person does, not you

Stop and ask the person for these. Tell them exactly what to do and what to send back.

| Step | Why it's theirs |
| --- | --- |
| Enrolling in the Apple Developer Program or a Google Play developer account, paying, accepting agreements | Legal and payment, under their identity |
| Signing in to App Store Connect, the Apple developer portal, Play Console or Google Cloud, and 2FA | Their accounts and devices |
| Creating the App ID, the app record, TestFlight groups and testers, the Play app and its setup tasks | Console-only steps tied to their account |
| Generating and downloading the App Store Connect API key (`.p8`, downloadable once) or a service-account JSON key | A credential only they may hold |
| Running `nitro-ship credentials` and answering its prompt | It reads the downloaded key into their Keychain |
| Deleting the downloaded key file afterwards, or moving it into a password manager | Their files |
| The first Android upload in Play Console, Play App Signing, export compliance answers, Beta App Review | Console-only, and some are legal statements |
| Approving the real `release` | It publishes a build to testers |
| Approving `credentials --repair --yes` or `devices add` | Deleting profiles and registering devices change their Apple Developer account |

What you can do: run `init`, edit `nitro-ship.json` with the IDs they give you, add the ignore rules, run `doctor`, `version` and any `--dry-run`, read the failed checks, and explain each next console step with its official link.

## When you're done

Report each command you ran with its exit code, the doctor checks that passed and failed, the dry-run plan you showed, and every step still waiting on the person.
