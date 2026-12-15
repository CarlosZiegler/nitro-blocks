public import Foundation
internal import NitroModules
import Network
import UIKit

public enum NitroOtaRuntime {
  static let service: OtaService? = {
    #if DEBUG
    // Installing Debug over Release on a simulator can retain old bundle resources.
    return nil
    #else
    guard let path = Bundle.main.url(forResource: "nitro-ota", withExtension: "json"),
      let data = try? Data(contentsOf: path),
      let configuration = try? JSONDecoder().decode(OtaConfiguration.self, from: data),
      configuration.appId == Bundle.main.bundleIdentifier,
      configuration.descriptor.schema == 1, configuration.descriptor.platform == "ios",
      isHexDigest(configuration.runtimeFingerprint), !configuration.publicKeys.isEmpty
    else { return nil }
    let root = URL.applicationSupportDirectory.appendingPathComponent("NitroOTA", isDirectory: true)
    do {
      let store = try OtaStore(root: root, scope: configuration.scope)
      return OtaService(configuration: configuration, store: store)
    } catch {
      NSLog("NitroOTA storage unavailable: %@", error.localizedDescription)
      return nil
    }
    #endif
  }()

  // Main-thread state of an in-process reload started by `applyNow()`.
  private static var reloader: (@Sendable () -> Void)?
  private static var reloadAttempt = ReloadAttempt()
  private static var cover: ReloadCover?

  private static let nativeListeners = NativeOtaListeners()

  /// Receives every OTA notice natively, before JavaScript exists: (type, updateId, detail).
  /// Failure details are stable codes such as `quarantined`, `network` or `other`.
  /// Register before `selectReleaseBundle` to see the notices of bundle selection.
  public static func addNativeListener(_ listener: @escaping (String, String?, String?) -> Void) {
    nativeListeners.add(listener)
    nativeListeners.attach(to: service)
  }

  /// The OTA update this process launched, after `selectReleaseBundle`. Nil for the embedded bundle.
  public static var launchUpdateId: String? { service?.launchedBundle?.id }

  /// SHA-256 of the launched bundle after `selectReleaseBundle`: the OTA bundle's digest, or the
  /// embedded bundle's digest recorded in `nitro-ota.json`.
  public static var launchBundleSha256: String? {
    guard let service else { return nil }
    return service.launchedBundle?.digest ?? embeddedSha256
  }

  public static var runtimeFingerprint: String? { service?.configuration.runtimeFingerprint }

  public static var channel: String? { service?.configuration.channel }

  private static let embeddedSha256: String? = {
    guard let path = Bundle.main.url(forResource: "nitro-ota", withExtension: "json"),
      let data = try? Data(contentsOf: path),
      let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let embedded = object["embedded"] as? [String: Any],
      let digest = (embedded["sha256"] as? String)?.lowercased(), isHexDigest(digest)
    else { return nil }
    return digest
  }()

  public static func selectReleaseBundle(embeddedURL: URL) -> URL {
    if reloadAttempt.bundleSelected() {
      let outgoing = cover
      cover = nil
      // The reload mounts its root later in the same main-queue block, so this runs after it.
      DispatchQueue.main.async {
        firstScreenPresented()
        outgoing?.fadeOut()
      }
    }
    do {
      return try service?.selectBundle() ?? embeddedURL
    } catch {
      NSLog("NitroOTA could not record the launch: %@", error.localizedDescription)
      return embeddedURL
    }
  }

  /// Gives `applyNow()` the host's in-process JavaScript reload, called on the main thread.
  /// A NitroUI app passes its app delegate's `reloadRuntime()`. Without it, `applyNow()` returns false.
  public static func setRuntimeReloader(_ reload: @escaping @Sendable () -> Void) {
    reloader = reload
  }

  /// Reloads the JavaScript runtime in this process behind a snapshot of the current screen.
  /// Call on the main thread, which is where NitroUI runs JavaScript.
  static func applyNow() -> Bool {
    guard Thread.isMainThread, let service, let reload = reloader, let id = reloadAttempt.arm(service)
    else { return false }
    cover = ReloadCover()
    DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
      // Even if capture failed, the outgoing runtime needs its generation and download state back.
      guard reloadAttempt.expire(id, service: service) else { return }
      cover?.remove()
      cover = nil
    }
    // NitroUIAppDelegate replaces the runtime on the next main-queue turn, after this JavaScript call returns.
    reload()
    return true
  }

  public static func firstScreenPresented() {
    do {
      try service?.firstScreenPresented()
    } catch {
      NSLog("NitroOTA could not confirm the launch: %@", error.localizedDescription)
    }
  }

  public static func releaseBundleDidFail() {
    do {
      try service?.launchFailed()
    } catch {
      NSLog("NitroOTA could not record the failure: %@", error.localizedDescription)
    }
  }
}

/// A window over the outgoing screen while the runtime reloads, faded out once the new root is mounted.
private final class ReloadCover {
  private let window: UIWindow

  init?() {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first,
      let source = scene.windows.first(where: \.isKeyWindow) ?? scene.windows.first,
      let snapshot = source.snapshotView(afterScreenUpdates: false)
    else { return nil }
    let controller = CoverController(dark: source.traitCollection.userInterfaceStyle == .dark)
    snapshot.frame = source.bounds
    controller.view.addSubview(snapshot)
    window = UIWindow(windowScene: scene)
    window.frame = source.frame
    window.windowLevel = source.windowLevel + 1
    window.rootViewController = controller
    window.isHidden = false
  }

  func fadeOut() {
    let window = window
    guard !UIAccessibility.isReduceMotionEnabled else {
      window.isHidden = true
      return
    }
    UIView.animate(
      withDuration: 0.25, delay: 0, options: [.curveEaseOut, .beginFromCurrentState],
      animations: { window.alpha = 0 },
      completion: { _ in window.isHidden = true }
    )
  }

  func remove() {
    window.isHidden = true
  }
}

private final class CoverController: UIViewController {
  private let dark: Bool

  init(dark: Bool) {
    self.dark = dark
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { nil }

  override var preferredStatusBarStyle: UIStatusBarStyle { dark ? .lightContent : .darkContent }
}


/// Holds native listeners strongly; the service only keeps weak observers.
private final class NativeOtaListeners: OtaObserver, @unchecked Sendable {
  private let lock = NSLock()
  private var listeners: [(String, String?, String?) -> Void] = []
  private var attached = false

  func add(_ listener: @escaping (String, String?, String?) -> Void) {
    lock.withLock { listeners.append(listener) }
  }

  func attach(to service: OtaService?) {
    guard let service else { return }
    let first = lock.withLock {
      defer { attached = true }
      return !attached
    }
    if first { service.observe(self) }
  }

  func receive(_ notice: OtaNotice) {
    let current = lock.withLock { listeners }
    for listener in current { listener(notice.type, notice.updateId, notice.code ?? notice.detail) }
  }
}

final class HybridNitroOta: HybridNitroOtaSpec, OtaObserver {
  // Events stop at a runtime that an in-process reload is replacing.
  private let generation = NitroOtaRuntime.service?.generation ?? 0
  private let listenersLock = NSLock()
  private var listeners: [Double: any Callback<OtaEvent, Void>] = [:]
  private var subscription: Double = 0

  private let network = NWPathMonitor()
  private var foreground: NSObjectProtocol?

  override init() throws {
    try super.init()
    NitroOtaRuntime.service?.observe(self)
    network.start(queue: DispatchQueue(label: "dev.nitro-ota.network"))
    foreground = NotificationCenter.default.addObserver(
      forName: UIScene.didActivateNotification, object: nil, queue: .main
    ) { [weak self] _ in
      self?.receive(OtaNotice(type: "foreground"))
    }
  }

  deinit {
    if let foreground { NotificationCenter.default.removeObserver(foreground) }
    network.cancel()
  }

  func getConditions() -> OtaConditions {
    let path = network.currentPath
    return OtaConditions(
      lowPower: ProcessInfo.processInfo.isLowPowerModeEnabled,
      metered: path.status == .satisfied ? (path.isExpensive || path.isConstrained) : nil
    )
  }

  func check() throws -> any Promise<OtaUpdate?> {
    .async { try await NitroOtaRuntime.service?.check()?.update }
  }

  func downloadAndStage() throws -> any Promise<OtaUpdate?> {
    .async { try await NitroOtaRuntime.service?.downloadAndStage()?.update }
  }

  func getStatus() -> OtaStatus {
    let status = NitroOtaRuntime.service?.status()
    return OtaStatus(
      enabled: status?.enabled ?? false, channel: NitroOtaRuntime.service?.configuration.channel,
      pendingUpdate: status?.pendingUpdate?.update, runtimeFingerprint: status?.fingerprint,
      launchUpdateId: status?.launch, stagedUpdateId: status?.staged, healthyUpdateId: status?.healthy,
      pendingAttempt: status?.pendingAttempt.map(Double.init), sequence: Double(status?.sequence ?? 0),
      installId: status?.installId
    )
  }

  func markReady(updateId: String) throws -> Bool {
    try NitroOtaRuntime.service?.markReady(updateId) ?? false
  }

  func applyNow() throws -> Bool {
    NitroOtaRuntime.applyNow()
  }

  func addListener(listener: any Callback<OtaEvent, Void>) -> Double {
    listenersLock.withLock {
      subscription += 1
      listeners[subscription] = listener
      return subscription
    }
  }

  func removeListener(subscription: Double) {
    listenersLock.withLock { _ = listeners.removeValue(forKey: subscription) }
  }

  func receive(_ notice: OtaNotice) {
    guard NitroOtaRuntime.service?.generation ?? 0 == generation else { return }
    let current = listenersLock.withLock { Array(listeners.values) }
    let event = OtaEvent(type: notice.type, updateId: notice.updateId, detail: notice.detail, progress: notice.progress)
    for listener in current { listener.callAndForget(event) }
  }
}

private extension OtaManifest {
  var update: OtaUpdate {
    OtaUpdate(
      updateId: id, sequence: Double(sequence), rollbackTo: rollbackTarget, channel: channel,
      createdAt: createdAt, size: Double(launchAsset.size), metadataJson: metadataJson
    )
  }
}
