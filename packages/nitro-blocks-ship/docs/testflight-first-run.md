# First TestFlight release for the Nitro Blocks example

This is the example app's checklist. For your own app, follow [Publish your app](https://nitroblocks.dev/docs/publish-your-app/), which covers the same console steps with placeholders.

## One-time setup

1. On the Mac that will sign the build, install the workspace dependencies with `pnpm install --frozen-lockfile` from the repository root. Use Node 24 or later, Bun, full Xcode, and `asc` 5.9.1 or later on `PATH`. Check the selected Xcode with `xcode-select --print-path`.
2. Choose a bundle ID you own, such as `com.yourcompany.nitroui`. The example builds as `com.example.nitroui` unless the `NITROUI_APP_ID` environment variable names another ID; the Xcode project and Gradle both read it, so export it in the shell you release from. In your Apple Developer account, register that explicit iOS bundle ID. In App Store Connect, open **Apps → + → New App**, choose iOS and that bundle ID, and fill in the name, primary language, SKU, and user access. In the app’s **TestFlight → Internal Testing**, create a group named `Internal` and add the intended App Store Connect users as testers. [Register an App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) · [Create an app record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app) · [Add internal testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers)
   Enable automatic distribution for `Internal` so it receives processed builds. Leave `ios.appStoreConnect.testflightGroups` unset for this setup. Use that field for any external groups you want the CLI to assign explicitly.
3. Have the Account Holder request App Store Connect API access if needed. As the Account Holder or an Admin, go to **Users and Access → Integrations → App Store Connect API → Team Keys**, then generate a team key with **Admin** access (App Manager is not enough for cloud-managed signing during export). Copy its **Key ID** and **Issuer ID**. Download the `.p8` once and keep it outside the repository. [Create a team API key](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)
4. Copy `apps/example/nitro-ship.json` to `apps/example/nitro-ship.local.json`. The copy is git-ignored, and the example's `ship` scripts read it instead of the committed config when it exists. In the copy, set `ios.bundleIdentifier` and `android.applicationId` to your ID, update the Keychain account and service names that contain `com.example.nitroui`, and replace the placeholders at `ios.appStoreConnect.apiKey.keyId` and `ios.appStoreConnect.apiKey.issuerId`. Find your 10-character Team ID under **Membership details** in your Apple Developer account and add it as `ios.teamId`. The checked-in config omits `teamId`. If Xcode also has no team set, `nitro-ship doctor --platform ios` will ask you to set it in its failed check. [Example config](../../../apps/example/nitro-ship.json) · [Find your Team ID](https://developer.apple.com/help/glossary/team-id)
5. Add a distribution app icon to the example’s `NitroUI` target before the first upload. Keep automatic signing enabled. If Xcode needs an Apple Distribution signing identity, have your Account Holder or Admin provision one for this Mac. [Prepare your app for distribution](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution) · [Distribution certificate access](https://developer.apple.com/help/account/certificates/certificates-overview/)
6. From a terminal at the repository root, import the key. When prompted, enter the absolute path to the downloaded `.p8`. Nitro Ship imports it into the Keychain service and account named in your `nitro-ship.local.json` (`nitro-ship` and `com.example.nitroui.app-store-connect` in the committed config).

   ```sh
   cd apps/example
   pnpm run ship credentials --platform ios
   ```

7. From `apps/example`, run the live preflight. It contacts App Store Connect to verify app access. The `ship` script passes `nitro-ship.local.json` to Nitro Ship, while a bare `pnpm exec nitro-ship` reads the committed `nitro-ship.json`.

   ```sh
   pnpm run ship doctor --platform ios
   ```

## Upload to TestFlight

Once doctor passes, return to the repository root and release.

```sh
pnpm --filter example run ship:ios
```

The production profile archives and exports the IPA, uploads it to App Store Connect, and waits for processing. TestFlight distributes the build to `Internal` automatically once the build is eligible. If Apple asks for export compliance, answer it in TestFlight.
