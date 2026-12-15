import Foundation

struct OtaNotice {
  let type: String
  var updateId: String? = nil
  var detail: String? = nil
  var progress: Double? = nil
  /// A stable failure code for native listeners; `detail` keeps the localized text for JavaScript.
  var code: String? = nil
}

/// Classifies an operation error as a manifest failure code, `network`, `storage` or `other`.
func otaFailureCode(_ error: Error) -> String {
  if let failure = error as? OtaFailure { return failure.rawValue }
  if error is URLError { return "network" }
  if error is CocoaError || error is POSIXError { return "storage" }
  return "other"
}

protocol OtaObserver: AnyObject {
  func receive(_ notice: OtaNotice)
}

private struct WeakObserver {
  weak var observer: (any OtaObserver)?
}

final class OtaService: @unchecked Sendable {
  let configuration: OtaConfiguration
  private let store: OtaStore
  private let lock = NSLock()
  private let eventLock = NSLock()
  private var observers: [WeakObserver] = []
  private var checkGeneration = 0
  private var checked: (envelope: OtaEnvelope, manifest: OtaManifest, url: URL)?
  // Internal so the launch tests can hold a download open.
  var downloading = false
  // An in-process reload is armed: downloads wait and the next selection runs as on a cold start.
  private var reloadArmed = false
  private var runtimeGeneration = 0
  private var resolved = false
  private var resolvedRollbackSignature: String?
  private var launch: Launch?
  private var presented = false
  private var readyRequested = false
  private var ready = false
  // The state replaced when a reload armed, kept so `cancelReload` can roll back a reload the host never performed.
  private var reloadSnapshot: ReloadSnapshot?

  private struct Launch {
    let manifest: OtaManifest
    let file: URL
    let rollbackSignature: String?
  }

  private struct ReloadSnapshot {
    let resolved: Bool
    let launch: Launch?
    let resolvedRollbackSignature: String?
    let presented: Bool
    let readyRequested: Bool
    let ready: Bool
  }

  init(configuration: OtaConfiguration, store: OtaStore) {
    self.configuration = configuration
    self.store = store
  }

  func observe(_ observer: any OtaObserver) {
    eventLock.withLock {
      observers.removeAll { $0.observer == nil }
      observers.append(WeakObserver(observer: observer))
    }
  }

  /// Increments when an in-process reload is armed. Listeners from an older JavaScript runtime stop receiving events.
  var generation: Int { eventLock.withLock { runtimeGeneration } }

  func emit(_ notice: OtaNotice) {
    let liveObservers = eventLock.withLock {
      observers.removeAll { $0.observer == nil }
      return observers.compactMap(\.observer)
    }
    for observer in liveObservers { observer.receive(notice) }
  }

  func check() async throws -> OtaManifest? {
    guard let url = checkURL else { return nil }
    let generation = lock.withLock {
      checkGeneration += 1
      checked = nil
      return checkGeneration
    }
    do {
      let (status, data) = try await OtaTransport.get(url, limit: OtaManifest.envelopeLimit, isEnvelope: true)
      guard status != 204 else {
        emit(OtaNotice(type: "checked"))
        return nil
      }
      guard let envelope = try? JSONDecoder().decode(OtaEnvelope.self, from: data)
      else { throw OtaFailure.malformed }
      let update = try lock.withLock {
        guard generation == checkGeneration else { return nil as OtaManifest? }
        let manifest = try verifyAdmission(envelope)
        checked = (envelope, manifest, url)
        return manifest
      }
      emit(OtaNotice(type: "checked", updateId: update?.id))
      return update
    } catch OtaFailure.replay {
      emit(OtaNotice(type: "checked"))
      return nil
    } catch {
      emit(OtaNotice(type: "rejected", detail: error.localizedDescription, code: otaFailureCode(error)))
      throw error
    }
  }

  func downloadAndStage() async throws -> OtaManifest? {
    let candidate = lock.withLock {
      guard !downloading, !reloadArmed, let checked else { return nil as (OtaEnvelope, OtaManifest, URL)? }
      downloading = true
      return (checked.envelope, checked.manifest, checked.url)
    }
    guard let (envelope, manifest, url) = candidate else { return nil }
    defer { lock.withLock { downloading = false } }

    do {
      if manifest.rollback == nil {
        guard let blobURL = URL(string: manifest.launchAsset.url, relativeTo: url)?.absoluteURL,
          isAllowed(blobURL)
        else { throw OtaFailure.malformed }
        let temp = try store.makeTemporaryBundle()
        defer { try? FileManager.default.removeItem(at: temp.deletingLastPathComponent()) }
        guard FileManager.default.createFile(atPath: temp.path, contents: nil) else { throw OtaFailure.storage }
        let output = try FileHandle(forWritingTo: temp)
        defer { try? output.close() }
        _ = try await OtaTransport.get(blobURL, limit: manifest.launchAsset.size, output: output) { progress in
          self.emit(OtaNotice(type: "downloadProgress", updateId: manifest.id, progress: progress))
        }
        try output.synchronize()
        try stage(envelope, temporaryBundle: temp)
      } else {
        try stage(envelope, temporaryBundle: nil)
      }
      emit(OtaNotice(type: "staged", updateId: manifest.id))
      return manifest
    } catch {
      emit(OtaNotice(
        type: "rejected", updateId: manifest.id, detail: error.localizedDescription, code: otaFailureCode(error)
      ))
      throw error
    }
  }

  func stage(_ envelope: OtaEnvelope, temporaryBundle: URL?) throws {
    try lock.withLock {
      let manifest = try verifyAdmission(envelope)
      var state = store.state
      if let target = manifest.rollbackTarget {
        if target != "embedded" { _ = try verifiedBundle(target, state: state) }
        state.staged = nil
        state.healthy = []
        state.rollback = envelope
      } else {
        guard let temporaryBundle else { throw OtaFailure.invalidBundle }
        if let previous = state.updates[manifest.id], previous.manifest != envelope.manifest {
          throw OtaFailure.malformed
        }
        try verifyBundle(temporaryBundle, manifest: manifest)
        try store.promote(temporaryBundle, manifest: manifest)
        state.updates[manifest.id] = envelope
        state.staged = manifest.id
      }
      state.sequence = manifest.sequence
      try store.commit(state)
      if checked?.manifest.id == manifest.id { checked = nil }
    }
  }

  private func verifyAdmission(_ envelope: OtaEnvelope) throws -> OtaManifest {
    let manifest = try OtaManifest.verify(
      envelope, scope: configuration.scope, keys: configuration.publicKeys,
      admission: (Date(), store.state.sequence)
    )
    if manifest.rollback == nil, store.state.quarantine.contains(quarantineKey(manifest)) {
      throw OtaFailure.quarantined
    }
    return manifest
  }

  private func verifiedBundle(_ id: String, state: OtaState) throws -> (OtaManifest, URL) {
    guard let envelope = state.updates[id] else { throw OtaFailure.rollbackTarget }
    let manifest = try OtaManifest.verify(envelope, scope: configuration.scope, keys: configuration.publicKeys)
    guard manifest.id == id, manifest.rollback == nil else { throw OtaFailure.malformed }
    guard !state.quarantine.contains(quarantineKey(manifest)) else { throw OtaFailure.quarantined }
    let url = store.blob(manifest.digest)
    try verifyBundle(url, manifest: manifest)
    return (manifest, url)
  }

  private func quarantineKey(_ manifest: OtaManifest) -> String {
    "\(manifest.runtimeFingerprint)/\(manifest.digest)"
  }

  private var checkURL: URL? {
    guard let base = configuration.baseURL, isAllowed(base),
      var components = URLComponents(url: base, resolvingAgainstBaseURL: false),
      components.query == nil, components.fragment == nil
    else { return nil }
    let scope = configuration.scope
    let labels = ["v1", scope.appId, scope.platform, scope.channel, "latest"]
    let encoded = labels.compactMap {
      $0.addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"))
    }
    guard encoded.count == labels.count else { return nil }
    let basePath = components.percentEncodedPath.replacingOccurrences(of: #"/+$"#, with: "", options: .regularExpression)
    components.percentEncodedPath = basePath + "/" + encoded.joined(separator: "/")
    components.queryItems = [
      URLQueryItem(name: "fingerprint", value: scope.runtimeFingerprint),
      URLQueryItem(name: "install", value: store.installId),
    ]
    return components.url
  }

  private func isAllowed(_ url: URL) -> Bool {
    guard let host = url.host, !host.isEmpty, url.user == nil, url.password == nil else { return false }
    if url.scheme?.lowercased() == "https" { return true }
    #if targetEnvironment(simulator)
    return configuration.testOnlyLoopback == true && url.scheme == "http" && host == "127.0.0.1"
      && url.port == configuration.baseURL?.port
    #else
    return false
    #endif
  }

  /// The update and bundle digest launched by this process, once selection has run.
  var launchedBundle: (id: String, digest: String)? {
    lock.withLock { launch.map { ($0.manifest.id, $0.manifest.digest) } }
  }

  struct Status {
    let enabled: Bool
    let fingerprint: String
    let launch: String?
    let staged: String?
    let healthy: String?
    let pendingAttempt: Int?
    let sequence: Int64
    let pendingUpdate: OtaManifest?
    let installId: String
  }

  func status() -> Status {
    lock.withLock {
      let state = store.state
      // A rollback is pending until bundle selection has processed that directive.
      let envelope = state.staged.flatMap { $0 == launch?.manifest.id ? nil : state.updates[$0] }
        ?? state.rollback.flatMap { $0.sig == resolvedRollbackSignature ? nil : $0 }
      let pending = envelope.flatMap {
        try? OtaManifest.verify($0, scope: configuration.scope, keys: configuration.publicKeys)
      }
      return Status(
        enabled: checkURL != nil, fingerprint: configuration.runtimeFingerprint,
        launch: launch?.manifest.id, staged: state.staged, healthy: state.healthy.first,
        pendingAttempt: state.pending?.attempt, sequence: state.sequence, pendingUpdate: pending,
        installId: store.installId
      )
    }
  }

  /// Arms an in-process reload of the JavaScript runtime. The next `selectBundle()` runs exactly as on a
  /// cold start: it counts an attempt and the selected update stays pending until `markReady` and native
  /// presentation. Returns false when this process has not selected a bundle yet, a download is writing,
  /// a reload is already armed, or no staged update or rollback differs from the running bundle.
  func prepareReload() -> Bool {
    let armed = lock.withLock { () -> Bool in
      guard resolved, !downloading, !reloadArmed else { return false }
      let state = store.state
      let staged = state.staged.map { $0 != launch?.manifest.id } ?? false
      let rollback = state.rollback.map { $0.sig != resolvedRollbackSignature } ?? false
      guard staged || rollback else { return false }
      reloadSnapshot = ReloadSnapshot(
        resolved: resolved, launch: launch, resolvedRollbackSignature: resolvedRollbackSignature,
        presented: presented, readyRequested: readyRequested, ready: ready
      )
      reloadArmed = true
      resolved = false
      launch = nil
      resolvedRollbackSignature = nil
      presented = false
      readyRequested = false
      ready = false
      return true
    }
    if armed { eventLock.withLock { runtimeGeneration += 1 } }
    return armed
  }

  /// Rolls back `prepareReload` when the host could not replace the runtime. The previously running
  /// bundle keeps its launch and listeners, so apply and download can be tried again. Returns true
  /// when a reload was armed and has now been cancelled.
  func cancelReload() -> Bool {
    let restored = lock.withLock { () -> Bool in
      guard reloadArmed, let snapshot = reloadSnapshot else { return false }
      reloadArmed = false
      resolved = snapshot.resolved
      launch = snapshot.launch
      resolvedRollbackSignature = snapshot.resolvedRollbackSignature
      presented = snapshot.presented
      readyRequested = snapshot.readyRequested
      ready = snapshot.ready
      reloadSnapshot = nil
      return true
    }
    if restored { eventLock.withLock { runtimeGeneration -= 1 } }
    return restored
  }

  func selectBundle() throws -> URL? {
    var notices: [OtaNotice] = []
    defer { notices.forEach(emit) }
    return try lock.withLock {
      if resolved { return launch?.file }
      resolved = true
      reloadArmed = false
      reloadSnapshot = nil
      var state = store.state
      let previous = state.pending
      state.pending = nil
      if let previous, previous.attempt >= 2 {
        quarantine(previous.updateId, in: &state)
        notices.append(OtaNotice(type: "rolledBack", updateId: previous.updateId, detail: "attempt-limit"))
      }
      var target: String?
      if let envelope = state.rollback {
        target = (try? OtaManifest.verify(
          envelope, scope: configuration.scope, keys: configuration.publicKeys
        ))?.rollbackTarget
        if target == nil { state.rollback = nil }
        resolvedRollbackSignature = state.rollback?.sig
      }
      let candidates = [state.staged, target].compactMap { $0 } + state.healthy
      var seen: Set<String> = []
      for id in candidates where id != "embedded" && seen.insert(id).inserted {
        let bundle: (OtaManifest, URL)
        do {
          bundle = try verifiedBundle(id, state: state)
        } catch {
          let detail = (error as? OtaFailure)?.rawValue ?? OtaFailure.invalidBundle.rawValue
          if detail == OtaFailure.invalidBundle.rawValue {
            quarantine(id, in: &state)
          } else {
            if state.staged == id { state.staged = nil }
            state.healthy.removeAll { $0 == id }
          }
          if target == id { state.rollback = nil }
          notices.append(OtaNotice(type: "rejected", updateId: id, detail: detail))
          continue
        }
        let (manifest, url) = bundle
        let attempt = previous?.updateId == id ? (previous?.attempt ?? 0) + 1 : 1
        state.pending = OtaState.Pending(updateId: id, attempt: attempt)
        try store.commit(state)
        launch = Launch(manifest: manifest, file: url, rollbackSignature: state.rollback?.sig)
        notices.append(OtaNotice(type: "launchStarted", updateId: id, detail: String(attempt)))
        return url
      }
      if previous != nil || !candidates.isEmpty || store.state.rollback != nil {
        try store.commit(state)
      }
      return nil
    }
  }

  func markReady(_ id: String) throws -> Bool {
    let confirmed = try lock.withLock {
      guard launch?.manifest.id == id.lowercased() else { return false }
      readyRequested = true
      return try confirmWhenReady()
    }
    if confirmed { emit(OtaNotice(type: "ready", updateId: id.lowercased())) }
    return lock.withLock { launch?.manifest.id == id.lowercased() && ready }
  }

  func firstScreenPresented() throws {
    let id = try lock.withLock {
      // The root that is on screen while a reload is armed belongs to the outgoing runtime.
      guard !reloadArmed else { return nil as String? }
      presented = true
      return try confirmWhenReady() ? launch?.manifest.id : nil
    }
    if let id { emit(OtaNotice(type: "ready", updateId: id)) }
  }

  private func confirmWhenReady() throws -> Bool {
    guard !ready, presented, readyRequested, let launch,
      store.state.pending?.updateId == launch.manifest.id
    else { return false }
    var state = store.state
    let id = launch.manifest.id
    state.pending = nil
    if state.staged == id { state.staged = nil }
    if state.rollback?.sig == launch.rollbackSignature {
      var fallback = state.healthy
      if let directive = state.rollback,
        let target = try OtaManifest.verify(
          directive, scope: configuration.scope, keys: configuration.publicKeys
        ).rollbackTarget, target != "embedded", !fallback.contains(target)
      {
        fallback.insert(target, at: 0)
      }
      state.healthy = [id] + fallback.filter { $0 != id }
      state.rollback = nil
    }
    try store.commit(state)
    ready = true
    return true
  }

  func launchFailed() throws {
    let id = try lock.withLock {
      guard let id = launch?.manifest.id, store.state.pending?.updateId == id else { return nil as String? }
      var state = store.state
      quarantine(id, in: &state)
      state.pending = nil
      try store.commit(state)
      return id
    }
    if let id { emit(OtaNotice(type: "rolledBack", updateId: id, detail: "launch-failed")) }
  }

  private func quarantine(_ id: String, in state: inout OtaState) {
    guard let envelope = state.updates[id],
      let manifest = try? OtaManifest.verify(envelope, scope: configuration.scope, keys: configuration.publicKeys),
      manifest.id == id, manifest.rollback == nil
    else { return }
    state.quarantine.insert(quarantineKey(manifest))
    if state.staged == id { state.staged = nil }
    state.healthy.removeAll { $0 == id }
  }
}
