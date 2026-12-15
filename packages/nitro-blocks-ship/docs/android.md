# Android releases

[Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/#play-console-app) walks through the Play Console and Google Cloud steps of a first release. This page covers the nitro-ship side: credentials, signing and publishing.

## One-time setup

1. Install a JDK supported by the app's Gradle wrapper, Android SDK and NDK, and
   bundletool. Set `ANDROID_HOME` to the SDK directory. The NitroUI example uses
   JDK 17, Android SDK platform 36, and NDK 29.0.14206865.
2. Run `nitro-ship init` from the app root if it needs a config. Check that
   `android.projectDir` contains
   `gradlew`, and that `android.applicationId` matches the package you will
   publish. The example uses `android`, module `app`, and
   `com.example.nitroui`.
3. Create the app in Play Console and a service account with release
   permissions, as in [Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/#play-console-app). Grant it
   access to this app with **View app information (read-only)** and
   **Release apps to testing tracks**, and **Release to production, exclude
   devices, and use Play App Signing** only if it will publish to production.
   [Google Play API setup](https://developers.google.com/android-publisher/getting_started) · [Play Console permissions](https://support.google.com/googleplay/android-developer/answer/9844686)
4. Keep the service-account JSON in a private location outside the repository.
   Set `NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE` to its absolute path and run
   `nitro-ship credentials --platform android`. The command records the file
   reference and configures upload signing. You can also set
   `android.play.serviceAccount` directly to a supported SecretRef, for example
   a Keychain or 1Password reference.
5. For a new upload key, credentials setup generates a JKS at
   `~/.nitro-ship/android/<applicationId>/upload.jks` and stores its passwords
   and path in Keychain by default. Back up the keystore and retain access to
   the passwords. For an existing Play app, reuse its registered upload key.
   Supply the absolute external keystore path, store password and key password
   through `NITRO_SHIP_ANDROID_IMPORT_PATH`,
   `NITRO_SHIP_ANDROID_IMPORT_STORE_PASSWORD` and
   `NITRO_SHIP_ANDROID_IMPORT_KEY_PASSWORD`. Set
   `NITRO_SHIP_ANDROID_IMPORT_KEY_ALIAS` when the alias differs from the default
   `upload`. If `android.keystore` is already configured, its `keyAlias` is used.
   Run the same credentials command and clear the import variables afterwards.
   If you already manage the path and passwords, configure their references in
   `android.keystore` directly.
6. Build your first signed AAB with `nitro-ship build --platform android` and
   upload it manually in Play Console. Google's Publishing API guide asks for
   an initial Console upload before you use the API; EAS reports that an
   API-first `draft` upload also works, but the manual upload settles Play App
   Signing at the same time. Complete the app's setup
   tasks and configure Play App Signing when prompted. Keep using the same
   upload key for subsequent bundles. Google uses the app signing key to sign
   the APKs it delivers to users.
   [First upload requirement](https://developers.google.com/android-publisher/edits/) · [Configure Play App Signing](https://developer.android.com/studio/publish/app-signing)

For the checked-in example, populate the service-account Keychain item
`nitro-ship.android.com.example.nitroui` / `play-service-account`
before running credentials setup. You can also set `android.play.serviceAccount`
to a file reference outside the repository. Credentials setup uses the
configured reference and can generate the upload keystore and save its Keychain
entries. To publish under your own application ID, export `NITROUI_APP_ID` (Gradle
reads it) and put your IDs in the git-ignored `apps/example/nitro-ship.local.json`,
which the example's `ship` scripts use instead of the committed config.
`credentials --platform android` always reads the committed `nitro-ship.json`.

## Build and publish

Set `android.play.track` to `internal`, `alpha`, `beta` or `production` for the
profile you want to ship; without it the track is `internal`. Set
`android.play.releaseStatus` to `completed` to roll out on that track. The
default `draft` saves the release in Play Console.

Production is never a default. A submission reaches the production track only
when `--track production` or `android.play.track: "production"` names it, and
only from a `store` profile: a profile with `distribution: "internal"` (such as
`preview`) fails before building, even when it inherits a production track from
the top-level `android` block. Give that profile its own
`android.play.track`, or pass `--track internal`.

```sh
nitro-ship doctor --platform android
nitro-ship release --platform android --profile production
```

`--track` overrides the configured track for one submission. The configured
`releaseStatus` and `rollout` belong to the configured track: a `--track` that
names another track starts from `draft` unless you also pass `--rollout`. A
staged rollout uses `--rollout <pct>` or `android.play.rollout`: 1 to 99 writes
an `inProgress` release with that user fraction, and 100 completes the
release. Staged rollouts work on beta and production only; `nitro-ship.json`
rejects `rollout` on another track or together with `releaseStatus`.
`android.play.changesNotSentForReview: true`
commits the edit without sending the changes for review, for apps whose
changes Play holds for manual sending.

```sh
nitro-ship submit --platform android --track production --rollout 10
nitro-ship submit --platform android --track production --rollout 100
```

To raise or halt an existing rollout, use Play Console for now. A Play app that
is still a draft accepts only `draft` releases until its setup tasks are done.

The OAuth check in `doctor` confirms that Google issues a token. Play evaluates
app and track permissions when you access the Publishing API. Coordinate
releases using the same service account. Google allows one open edit per user
per app, and a concurrent edit or Console change can invalidate your release.
[Google Play edit lifecycle](https://developers.google.com/android-publisher/edits/)

Use `--dry-run` with `build` or `submit` for the Gradle, bundletool, and Play
request plan. Release bundling runs through NitroUI's Gradle plugin. Signed,
validated AABs are saved under `build/nitro-ship/`, next to a universal APK
(`<applicationId>-<versionCode>-universal.apk`) that bundletool signs with the
upload key. Install it with `adb install` on an emulator or test device, or
share it directly. Play delivers copies signed with the app signing key, so a
sideloaded APK and a Play install cannot update each other. To submit an existing
bundle, use `nitro-ship submit --platform android --path /path/to/app.aab`.
