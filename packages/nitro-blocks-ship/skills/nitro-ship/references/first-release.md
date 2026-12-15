# First release: store setup

What has to exist before `doctor` can pass, split into the person's steps and yours. The public guide walks through the same console screens: https://nitroui.zietec.dev/docs/publish-your-app/. Send the person the step and its official link; wait for them to confirm and to send back the non-secret values.

## iOS and TestFlight

| # | The person | You |
| --- | --- | --- |
| 1 | Joins the [Apple Developer Program](https://developer.apple.com/programs/enroll/). In the [developer portal](https://developer.apple.com/account), checks **which team is selected in the top-right header** and switches to the team they publish with. Accounts with several teams can open on a different team than App Store Connect. | Ask which team they publish with. |
| 2 | Registers an explicit App ID: Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → App. Description without special characters, explicit bundle ID in reverse-DNS form. It must exist before the app record. [Register an App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) | Read the bundle ID from the Xcode project (`init` does) so they register the same one. |
| 3 | In [App Store Connect](https://appstoreconnect.apple.com) → Apps → **+** → New App: platform iOS, a name unique on the App Store, primary language, the bundle ID from step 2, a SKU, user access. A "could not save user access" notice right after creation is harmless: the app is created with full access. [Add a new app](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app) | Nothing. `appStoreConnect.appId` can stay unset: nitro-ship looks the app up by bundle ID. |
| 4 | Users and Access → Integrations → App Store Connect API → **Team Keys**: generates a key with the **Admin** role (an App Manager key fails the export with "Cloud signing permission error" unless the Mac has a local Apple Distribution certificate), downloads the `.p8` (only once), and copies the Key ID and the Issuer ID. Only the Account Holder or an Admin can generate team keys, and the Account Holder may first have to request API access. If they already downloaded a key, they skip the download and use that key's IDs. [App Store Connect API](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) | Ask for the Key ID, the Issuer ID and the 10-character Team ID (Membership details in the developer portal). Never ask for the `.p8`. |
| 5 | Runs `nitro-ship credentials --platform ios` in their terminal and pastes the absolute path of the `.p8` when prompted. Then deletes the downloaded file or moves it into their password manager. | Before that, write the IDs and a Keychain reference into `nitro-ship.json` (below). |
| 6 | Creates an internal TestFlight group, adds testers, turns on automatic distribution. Installs TestFlight on the device. [Add internal testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers) | Check that the app's Xcode target has a distribution app icon (`doctor` doesn't), run `doctor --platform ios` until it passes, then `release --platform ios --dry-run`. [Prepare for distribution](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution) |
| 7 | Says go for the real release. Answers the export compliance question in TestFlight if Apple asks, and waits for processing. | Run `release --platform ios`. Report the App Store Connect URL it prints. Set `ITSAppUsesNonExemptEncryption` in Info.plist only with the person's answer: it is their export declaration. |

The `ios` section, with placeholders:

```json
{
  "ios": {
    "project": "ios/MyApp.xcodeproj",
    "scheme": "MyApp",
    "bundleIdentifier": "com.example.myapp",
    "teamId": "<TEAM_ID>",
    "appStoreConnect": {
      "apiKey": {
        "keyId": "<KEY_ID>",
        "issuerId": "<ISSUER_ID>",
        "privateKey": {
          "keychain": { "service": "nitro-ship", "account": "com.example.myapp.app-store-connect" }
        }
      }
    }
  }
}
```

With 1Password, use `"privateKey": { "op": "op://<vault>/<item>/<field>" }` instead; `credentials` then only checks that `op` can read it. Leave `testflightGroups` unset for internal testing: internal groups receive builds through automatic distribution, and the CLI skips internal groups if you list them.

A team API key with an issuer ID lets Xcode sign with automatic signing through the key. An individual key (no issuer ID) needs the team signed in under Xcode Settings → Accounts. Details: `docs/ios.md`.

## Android and Google Play

| # | The person | You |
| --- | --- | --- |
| 1 | Has a [Play Console](https://play.google.com/console) developer account and creates the app. | Check `android.applicationId` in `nitro-ship.json` matches the package they create. |
| 2 | In a Google Cloud project, enables the Google Play Android Developer API, creates a service account with a JSON key, and invites its email in Play Console → Users and permissions with access to the app and **Release apps to testing tracks** (plus **Release to production, exclude devices, and use Play App Signing** for production). [Google Play API setup](https://developers.google.com/android-publisher/getting_started) · [Play Console permissions](https://support.google.com/googleplay/android-developer/answer/9844686) | Set `android.play.track` (for example `internal`) and leave `releaseStatus` at `draft` until they want rollouts to complete. |
| 3 | Keeps the JSON outside the repository, sets `NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE` to its path in their shell, and runs `nitro-ship credentials --platform android`. That also generates an upload keystore (or imports an existing one) into the Keychain. They back up the keystore and its passwords. | Never read the JSON or the keystore. |
| 4 | Uploads the **first** AAB by hand in Play Console (internal testing is enough) and accepts Play App Signing. Google's API guide still asks for one Console upload before the API is used. EAS reports that an API-first draft upload works, but the manual upload is the safe path because it also settles Play App Signing. [First upload](https://developers.google.com/android-publisher/edits/) | Run `nitro-ship build --platform android` and tell them the AAB path under `build/nitro-ship/`. The universal APK next to it installs on test devices without Play. |
| 5 | Says go for API releases. | `doctor --platform android`, `release --platform android --dry-run`, then `release --platform android`. |

Details, including the import variables for an existing upload key: `docs/android.md`.
