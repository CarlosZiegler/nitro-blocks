# Ship the NitroUI example to TestFlight

The example already includes `nitro-ship.json`. Follow the [TestFlight first-run guide](testflight-first-run.md) to set it up. For any other app, [Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/) walks through the App Store Connect and TestFlight console steps; this page covers what nitro-ship does with them.

## One-time setup for a new app

1. Install the workspace dependencies, full Xcode, and `asc` 5.9.1 or later on the Mac that will sign the build. Ensure `asc` is on `PATH` and that the full Xcode installation is selected with `xcode-select`.
2. Complete the console steps in [Publish your app](https://nitroui.zietec.dev/docs/publish-your-app/#apple-developer-program): check which team the developer portal has selected, register the explicit App ID (`com.example.nitroui` for the example), create the app record in App Store Connect, and create an internal TestFlight group with its testers.
3. Generate an App Store Connect **team** API key with the **Admin** role (an App Manager key cannot use cloud-managed signing, so the export fails unless a local Apple Distribution certificate exists), as in [Create an App Store Connect API key](https://nitroui.zietec.dev/docs/publish-your-app/#api-key). Download the `.p8` to a secure location outside the repository and copy the Key ID, the Issuer ID and the 10-character Apple Developer Team ID. Confirm that your team grants the signing access needed for Xcode to create or use the distribution certificate and provisioning profile. [Cloud-managed certificates](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/)
4. If your app needs a config, run `nitro-ship init` from its root. Set the `ios` portion of `nitro-ship.json` using your IDs.

   ```json
   {
     "ios": {
       "project": "ios/NitroUI.xcodeproj",
       "scheme": "NitroUI",
       "bundleIdentifier": "com.example.nitroui",
       "teamId": "<Apple Developer Team ID>",
       "appStoreConnect": {
         "apiKey": {
           "keyId": "<API Key ID>",
           "issuerId": "<API Issuer ID>",
           "privateKey": {
             "keychain": {
               "service": "nitro-ship",
               "account": "com.example.nitroui.app-store-connect"
             }
           }
         }
       }
     }
   }
   ```

   Enable automatic distribution for the internal group in TestFlight so it receives processed builds. Omit `appStoreConnect.testflightGroups` for internal testing. To distribute to external testers, list the exact external group names or IDs in `testflightGroups`. The CLI skips internal groups if they appear in the list.

   Set `app.version` to a marketing version with one to three numeric parts, such as `1.0`. Keep the app target's signing style set to Automatic. You can omit `teamId` when the selected app target already defines `DEVELOPMENT_TEAM`. You can also omit `appStoreConnect.appId` to have `nitro-ship` look up the Apple ID by bundle ID.
5. Run `nitro-ship credentials --platform ios` in a terminal. If the Keychain entry is missing, provide the absolute path to the downloaded `.p8` when prompted. For 1Password, use `"privateKey": { "op": "op://Vault/Item/Private Key" }` and make the field readable with `op`. The command verifies the reference. During a release, `asc` and Xcode receive the key as a path to a temporary mode-0600 file in the run's private scratch directory (`ASC_PRIVATE_KEY_PATH` for `asc`), which the CLI removes when the run ends. The key itself never appears in a command line or a child process environment. [asc environment authentication](https://github.com/rorkai/App-Store-Connect-CLI/blob/main/cicd/overview.mdx)
6. Run `nitro-ship doctor --platform ios`. The App Store Connect access check contacts Apple. It runs `asc auth status --validate` against stored `asc` profiles and looks up the app using the release credential. `--dry-run` skips both calls.

Add this entry to your app's `.gitignore` to keep exported IPAs local.

```gitignore
/build/nitro-ship/
```

## Release

Run these commands from `apps/example`.

```sh
nitro-ship release --platform ios --dry-run
nitro-ship release --platform ios
```

The shared `NitroUI` scheme already runs `nitro-ui bundle --xcode` during the Release archive. The phase builds the iOS JavaScript bundle, static framework source, and asset catalog in Xcode's build directories. Add a distribution app icon to the example's Xcode target before the first upload. The CLI overrides the marketing version and build number for the archive and exports the IPA to `build/nitro-ship/ios-<version>-<build>.ipa`. [Prepare for Apple distribution](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution)

The store profile uses the next build number reported by `asc` for that iOS marketing version, including uploads in flight. A version with no observed builds uses `CURRENT_PROJECT_VERSION`. Set `autoIncrement: false` for a profile to always use that setting. Run releases for the same app and version one at a time because two builds can observe the same next number before either uploads.

The internal profile (such as `preview`) exports with Xcode's `release-testing` method for installation on devices registered with your Apple Developer team. It saves the IPA as `build/nitro-ship/ios-internal-<version>-<build>.ipa` and skips TestFlight. Use a store profile and an App Store Connect-signed IPA for TestFlight submission.

To submit an existing IPA, run `nitro-ship submit --platform ios --path build/nitro-ship/ios-1.0.0-42.ipa`. By default the command waits for Apple and adds the build to the configured external TestFlight groups. `--skip-wait` uploads the IPA and leaves processing and external group assignment for later. External groups can require export compliance and Apple Beta App Review.

If processing times out, check TestFlight before re-uploading. Use the existing build ID to resume waiting or assign groups after the build is ready.

```sh
asc builds wait --build-id BUILD_ID --fail-on-invalid
asc builds add-groups --build-id BUILD_ID --group "External Testers" --skip-internal
```

## Signing assets and ad hoc devices

nitro-ship signs with Xcode automatic signing. Archive and export pass the team API key to `xcodebuild -allowProvisioningUpdates`, so Xcode creates or renews the distribution certificate (cloud-managed with an Admin key) and the Xcode-managed App Store or ad hoc profile on demand. Nothing has to be created by hand, and no certificate or profile is stored in the repository.

`nitro-ship credentials --platform ios` also audits what the API key can see, with read-only calls: distribution certificates and their expiry, the portal profiles of the bundle ID with their state, expiry and certificate, and the number of enabled ad hoc devices. Anything that expires within 30 days or can no longer sign is a warning. Apple's API does not list Xcode-managed profiles, so an app signed only by nitro-ship shows none. Profiles made by other tools (EAS, fastlane, the portal) are listed and checked.

```sh
nitro-ship credentials --platform ios --repair        # list stale profiles of this bundle ID
nitro-ship credentials --platform ios --repair --yes  # delete them
```

`--repair --yes` deletes only invalid, expired or orphaned profiles of the configured bundle ID, and only after App Store Connect returned a complete, valid certificate list. A profile whose certificate relationship is missing or truncated in the response is reported as `certificate: "unknown"` and is never deleted. It never revokes certificates: a revoked distribution certificate breaks every app that uses it, so do that in the developer portal.

For an internal (ad hoc) build, register the test devices first. Apple allows 100 devices per class each membership year.

```sh
nitro-ship devices                                   # list registered devices
nitro-ship devices add --name "QA iPhone" --udid <UDID>
nitro-ship devices add --via-url                     # serves on this Mac's LAN address, port 8080
nitro-ship build --platform ios --profile preview
```

`--via-url` prints a URL and a QR code. The tester opens it on the iPhone, installs the profile that reports the device's UDID, and asc registers the device. The iPhone must be on the same network as the Mac: nitro-ship listens on the Mac's LAN address (for example `192.0.2.20:8080`), and replaces a wildcard or loopback `--listen` host such as `0.0.0.0` with it, because asc builds the URL from that address. Pass `--listen <lan-ip>:<port>` to choose the address, or `--public-url https://…` with a tunnel that forwards to `--listen`. The command fails (non-zero exit) when the session ends without a registered device. The next internal build includes the new device because automatic signing regenerates the ad hoc profile during export. Install the resulting `.ipa` by dragging it onto the device in Xcode's Devices and Simulators window or with Apple Configurator. nitro-ship does not host over-the-air install links yet.

## Existing asc profiles

If your setup already uses named `asc` profiles, you can authenticate with one by omitting `ios.appStoreConnect.apiKey` and setting `ASC_PROFILE` for the release process. In this setup, configure the Apple Developer team in Xcode Settings → Accounts so automatic signing can authenticate. Use the same Xcode account setup if your configured API key is an individual key, which has no issuer ID.

```sh
asc auth login --name nitro-ui-example --key-id KEY_ID --issuer-id ISSUER_ID \
  --private-key /absolute/path/to/AuthKey_KEY_ID.p8
asc --profile nitro-ui-example auth status
ASC_PROFILE=nitro-ui-example nitro-ship release --platform ios
```
