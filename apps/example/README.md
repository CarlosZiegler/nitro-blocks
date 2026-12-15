# Nitro Blocks example app

The catalog app for Nitro Blocks. Run it with `pnpm --filter example ios` or `pnpm --filter example android` after `pnpm install` at the repository root.

## App id and release configuration

The committed configuration is a template that builds and runs for anyone:

| File | Committed value | Private override (git-ignored) |
| --- | --- | --- |
| iOS bundle ID, Android application ID | `com.example.nitroui` | Export `NITROUI_APP_ID=<your id>` before building (Xcode reads it as a build setting, Gradle as an environment variable or the `nitroui.appId` Gradle property). |
| `nitro-ship.json` | Placeholder App Store Connect key, no team ID, `https://ota.example.com` | `nitro-ship.local.json` next to it. `pnpm --filter example ship …` uses it instead of `nitro-ship.json` when it exists. |
| `ota/config.json` | Placeholder update server, no trusted key (OTA stays off in Release builds) | `ota/config.local.json` with the same shape: `channel`, `baseURL` and `publicKeys`. |
| `nitro-cloud.local.json.example` | Example Nitro Cloud reporting settings | `nitro-cloud.local.json`. |

Keep the app ID in `nitro-ship.local.json` and `NITROUI_APP_ID` the same: Nitro Ship checks that the Xcode target and the Gradle application ID match its configuration.

Debug Android builds are signed with the Android Gradle Plugin's default debug keystore (`~/.android/debug.keystore`), which the plugin creates on the first build. Release signing comes from the keystore configured in `nitro-ship.json`; see [Nitro Ship for Android](../../packages/nitro-blocks-ship/docs/android.md).
