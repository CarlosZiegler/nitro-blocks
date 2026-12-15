import NitroOTA
import NitroObserve
import NitroUIApp
import NitroUIDev
import NitroUIRuntime
import UIKit

@main
final class AppDelegate: NitroUIAppDelegate {
  // NitroUIAppDelegate selects the Release bundle inside `super.application(_:didFinishLaunchingWithOptions:)`,
  // so observation starts and the OTA listener is registered before that call.
  override func releaseBundleURL(embeddedURL: URL) -> URL {
    let url = NitroOtaRuntime.selectReleaseBundle(embeddedURL: embeddedURL)
    NitroObserveRuntime.bundleSelected(
      updateId: NitroOtaRuntime.launchUpdateId, sha256: NitroOtaRuntime.launchBundleSha256
    )
    return url
  }

  override func releaseBundleDidFail(error: Error) {
    NitroOtaRuntime.releaseBundleDidFail()
    // After OTA's own rollback notice, so the queue written here holds both events. The error's
    // description carries the JavaScript stack, recorded as a js_fatal crash of this session.
    NitroObserveRuntime.launchFailed(error: String(describing: error))
  }

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    if NitroObserveRuntime.start(
      runtimeFingerprint: NitroOtaRuntime.runtimeFingerprint, channel: NitroOtaRuntime.channel
    ) {
      NitroOtaRuntime.addNativeListener(NitroObserveRuntime.recordOtaNotice)
    }
    nitroUIRegisterAppModules()
    registerDevLoader()
    // "Restart now" on an OTA update reloads JavaScript in this process through NitroUI's runtime reload.
    NitroOtaRuntime.setRuntimeReloader { [weak self] in
      MainActor.assumeIsolated { self?.reloadRuntime() }
    }
    // Native chrome (tab bar, back buttons, system controls) uses the Slate accent from nitro-blocks/theme.
    UIView.appearance().tintColor = UIColor { traits in
      traits.userInterfaceStyle == .dark
        ? UIColor(red: 118 / 255, green: 173 / 255, blue: 1, alpha: 1)
        : UIColor(red: 0, green: 84 / 255, blue: 198 / 255, alpha: 1)
    }
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
