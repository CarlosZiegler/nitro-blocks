import Darwin
import Foundation
internal import NitroModules
import UIKit

/// Native entry points for the app host. They work before JavaScript starts.
public enum NitroObserveRuntime {
  private static let lock = NSLock()
  private static var started = false
  private static var current: ObserveClient?
  private static var foregroundObserver: NSObjectProtocol?
  private static var diagnostics: ObserveMetricKitSubscriber?

  static var client: ObserveClient? { lock.withLock { current } }

  /// Reads `nitro-observe.json` from the app bundle and starts a session. Without a valid resource
  /// the module stays disabled: no files and no network. Returns true on the first call in this
  /// process, so the host can register its OTA listener once.
  @discardableResult
  public static func start(runtimeFingerprint: String? = nil, channel: String? = nil) -> Bool {
    lock.withLock {
      guard !started else { return false }
      started = true
      #if DEBUG
      // Installing Debug over Release on a simulator can retain old bundle resources.
      return true
      #else
      #if targetEnvironment(simulator)
      let loopbackHost: String? = "127.0.0.1"
      #else
      let loopbackHost: String? = nil
      #endif
      guard let url = Bundle.main.url(forResource: "nitro-observe", withExtension: "json"),
        let data = try? Data(contentsOf: url),
        let configuration = ObserveConfiguration.parse(data, loopbackHost: loopbackHost)
      else { return true }
      let info = Bundle.main.infoDictionary ?? [:]
      let os = ProcessInfo.processInfo.operatingSystemVersion
      guard let app = ObserveAppInfo.make(
        appId: Bundle.main.bundleIdentifier, platform: "ios",
        version: info["CFBundleShortVersionString"] as? String, buildNumber: info["CFBundleVersion"] as? String,
        runtimeFingerprint: runtimeFingerprint, channel: channel,
        osVersion: ObserveFormat.osVersion(major: os.majorVersion, minor: os.minorVersion), model: deviceModel()
      ) else {
        NSLog("NitroObserve: the bundle identifier is not a valid app id")
        return true
      }
      let directory = URL.applicationSupportDirectory.appendingPathComponent("NitroObserve", isDirectory: true)
      let client = ObserveClient(
        configuration: configuration, app: app, directory: directory,
        executable: Bundle.main.executableURL?.lastPathComponent
      )
      current = client
      let subscriber = ObserveMetricKitSubscriber(client: client)
      diagnostics = subscriber
      DispatchQueue.global(qos: .utility).async { subscriber.start() }
      foregroundObserver = NotificationCenter.default.addObserver(
        forName: UIScene.willEnterForegroundNotification, object: nil, queue: nil
      ) { _ in
        client.foreground()
      }
      return true
      #endif
    }
  }

  /// Adapter for NitroOTA's native notices: `NitroOtaRuntime.addNativeListener(NitroObserveRuntime.recordOtaNotice)`.
  public static func recordOtaNotice(type: String, updateId: String?, detail: String?) {
    client?.recordOtaNotice(type: type, updateId: updateId, detail: detail)
  }

  /// Call after the Release bundle has been selected, with the selected OTA update (nil for the
  /// embedded bundle) and its SHA-256.
  public static func bundleSelected(updateId: String?, sha256: String?) {
    client?.bundleSelected(updateId: updateId, sha256: sha256)
  }

  /// Call from the launcher's fatal evaluation or mount failure callback. Writes synchronously.
  public static func launchFailed() {
    client?.launchFailed()
  }

  /// Like `launchFailed()`, with the error's description (`String(describing: error)`). The
  /// JavaScript error in it is also recorded as a `js_fatal` crash of this session.
  public static func launchFailed(error: String?) {
    client?.launchFailed(error: error)
  }

  /// The hardware model identifier (`iPhone16,2`); the simulated model on the simulator.
  private static func deviceModel() -> String? {
    if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return simulated }
    var system = utsname()
    uname(&system)
    return withUnsafeBytes(of: &system.machine) { bytes in
      String(decoding: bytes.prefix { $0 != 0 }, as: UTF8.self)
    }
  }
}

final class HybridNitroObserve: HybridNitroObserveSpec {
  func setConsent(granted: Bool) {
    NitroObserveRuntime.client?.setConsent(granted)
  }

  func getConsent() -> String {
    NitroObserveRuntime.client?.consent.rawValue ?? ObserveConsent.unset.rawValue
  }

  func getSessionId() -> String? {
    NitroObserveRuntime.client?.sessionId
  }

  func isEnabled() -> Bool {
    NitroObserveRuntime.client != nil
  }

  func flush() throws -> any Promise<Bool> {
    .async {
      guard let client = NitroObserveRuntime.client else { return false }
      return await withCheckedContinuation { continuation in
        client.flush { continuation.resume(returning: $0) }
      }
    }
  }

  func recordJsError(name: String, message: String, stack: String, fatal: Bool) {
    NitroObserveRuntime.client?.recordJsError(name: name, message: message, stack: stack, fatal: fatal)
  }

  func getQueueStats() -> ObserveQueueStats {
    let stats = NitroObserveRuntime.client?.queueStats() ?? (events: 0, bytes: 0)
    return ObserveQueueStats(events: Double(stats.events), bytes: Double(stats.bytes))
  }
}
