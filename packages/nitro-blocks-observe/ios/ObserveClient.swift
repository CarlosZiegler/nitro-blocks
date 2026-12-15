import Darwin
import Foundation

enum ObserveConsent: String {
  case granted, denied, unset
}

/// Records launch and OTA health events into a durable queue and uploads them in batches.
///
/// Thread-safe. Recording only touches memory and schedules work: file writes run on a serial
/// I/O queue and uploads on a separate serial upload queue, so a slow network never delays a write.
final class ObserveClient: @unchecked Sendable {
  let configuration: ObserveConfiguration
  let app: ObserveAppInfo

  private let directory: URL
  private let pid: Int32
  private let executable: String?
  private let excludeFromBackup: Bool
  private let clock: () -> Int64
  private let random: () -> Double
  private let transport: ObserveTransport
  private let scheduling: Bool
  private let log: (String) -> Void

  private let lock = NSLock()
  private let fileLock = NSLock()
  private let ioQueue = DispatchQueue(label: "dev.nitro-observe.io", qos: .utility)
  private let uploadQueue = DispatchQueue(label: "dev.nitro-observe.upload", qos: .utility)

  // Guarded by `lock`.
  /// The current session: one per JavaScript runtime, so an in-process reload starts a new one.
  private var currentSession: String
  private var startedAt: Int64
  /// Every session of this process, never attributed an OS diagnostic (those come from earlier processes).
  private var processSessions: Set<String>
  private var queue: ObserveQueue
  private var consentValue: ObserveConsent
  private var generation = 0
  private var persistScheduled = false
  private var selected = false
  private var sessionBundle: ObserveBundle?
  private var sessionRecorded = false
  private var selectionFailures: [ObserveNoticeEvent] = []
  private var failures = 0
  private var batchLimit = ObserveUploadPolicy.maxBatchEvents
  private var nextAllowedAt: Int64 = 0
  private var scheduledAt: Int64?
  private var scheduleToken = 0
  private var uploadEpoch = 0
  private var activeUpload: ObserveUpload?
  private var ring = ObserveSessionRing()
  private var seenDiagnostics = ObserveSeenDiagnostics()
  private var jsFatalRecorded = false
  private var jsErrorKeys: Set<String> = []

  // Guarded by `fileLock`.
  private var writtenGeneration = 0
  private var installId: String?

  static let debounce: Double = 10
  static let afterSelection: Double = 3
  static let afterForeground: Double = 2
  /// Distinct non-fatal JavaScript errors recorded per session.
  static let maxJsErrors = 25

  init(
    configuration: ObserveConfiguration, app: ObserveAppInfo, directory: URL, excludeFromBackup: Bool = true,
    clock: @escaping () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) },
    random: @escaping () -> Double = { Double.random(in: 0..<1) },
    scheduling: Bool = true,
    log: @escaping (String) -> Void = { NSLog("NitroObserve: %@", $0) },
    pid: Int32 = ProcessInfo.processInfo.processIdentifier, executable: String? = nil,
    transport: @escaping ObserveTransport = ObserveHTTP.post
  ) {
    self.configuration = configuration
    self.pid = pid
    self.executable = executable
    self.app = app
    self.directory = directory
    self.excludeFromBackup = excludeFromBackup
    self.clock = clock
    self.random = random
    self.scheduling = scheduling
    self.log = log
    self.transport = transport
    let now = clock()
    startedAt = now
    currentSession = ObserveFormat.uuidV7(now: now, random: ObserveFormat.randomBytes(10))
    processSessions = [currentSession]
    // Reading never creates the directory: a disabled or unconsented install writes nothing.
    let consentText = (try? String(contentsOf: directory.appendingPathComponent("consent"), encoding: .utf8))
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
    let consent = consentText.flatMap(ObserveConsent.init(rawValue:)) ?? .unset
    consentValue = consent
    let collecting = configuration.requireConsent ? consent == .granted : consent != .denied
    // Events queued before consent was required or withdrawn are never loaded.
    if collecting, let data = try? Data(contentsOf: directory.appendingPathComponent("queue")) {
      queue = ObserveQueue.load(data, now: now)
    } else {
      queue = ObserveQueue()
    }
    if collecting {
      if let data = try? Data(contentsOf: directory.appendingPathComponent("sessions")) {
        ring = ObserveSessionRing.load(data)
      }
      if let data = try? Data(contentsOf: directory.appendingPathComponent("diagnostics-seen")) {
        seenDiagnostics = ObserveSeenDiagnostics.load(data)
      }
    }
    // A previous process may have stopped after saving denial and before removing the files.
    if consent == .denied { fileLock.withLock { purgeLocalData() } }
  }

  // MARK: Recording

  var consent: ObserveConsent { lock.withLock { consentValue } }

  /// The session of the running JavaScript runtime.
  var sessionId: String { lock.withLock { currentSession } }

  var isCollecting: Bool { lock.withLock { collecting } }

  private var collecting: Bool {
    configuration.requireConsent ? consentValue == .granted : consentValue != .denied
  }

  func recordOtaNotice(type: String, updateId: String?, detail: String?) {
    guard let mapped = ObserveMapping.notice(type: type, updateId: updateId, detail: detail) else { return }
    let recorded = lock.withLock {
      if collecting, !selected, (mapped.type == .otaRejected || mapped.type == .otaRolledBack) {
        selectionFailures.append(mapped)
      }
      return append(mapped.type, updateId: mapped.updateId, attempt: mapped.attempt, detail: mapped.detail)
    }
    if recorded { didRecord(uploadAfter: ObserveClient.debounce) }
  }

  /// Records the bundle the JavaScript runtime runs. The first call of a process also records a fallback
  /// for each candidate that failed selection. A later call is an in-process reload (NitroOTA's
  /// "Restart now" through `reloadRuntime()`): it starts a new session for the new runtime, so its
  /// sessions, crashes and source map belong to the bundle it loaded.
  func bundleSelected(updateId: String?, sha256: String?) {
    let recorded = lock.withLock {
      let reload = selected
      if reload { startSession() }
      selected = true
      let bundle = ObserveBundle(updateId: updateId, sha256: sha256)
      sessionBundle = bundle
      guard collecting else { return false }
      sessionRecorded = append(.sessionStarted, bundle: bundle)
      rememberSession(bundle)
      if !reload {
        for failure in selectionFailures {
          append(.launchFallback, updateId: failure.updateId, detail: failure.detail ?? "other")
        }
      }
      return sessionRecorded
    }
    if recorded { didRecord(uploadAfter: ObserveClient.afterSelection) }
  }

  /// Must hold `lock`. A new session in this process, with its own fatal error and error budget.
  private func startSession() {
    let now = clock()
    currentSession = ObserveFormat.uuidV7(now: now, random: ObserveFormat.randomBytes(10))
    startedAt = now
    processSessions.insert(currentSession)
    sessionRecorded = false
    jsFatalRecorded = false
    jsErrorKeys = []
    generation += 1
  }

  /// Records a fatal launch failure and writes the queue before returning; the process may die next.
  /// With the error's description, also records the JavaScript error as a `js_fatal` crash.
  func launchFailed(error: String? = nil) {
    let report = error.map { description -> ObserveCrashReport in
      let (name, message) = ObserveCrashText.describe(description)
      return ObserveClient.jsReport(kind: .jsFatal, name: name, message: message, stack: description)
    }
    let recorded = lock.withLock {
      let failed = append(.launchFailed, updateId: sessionBundle?.updateId)
      guard failed, let report else { return failed }
      recordJsFatal(report)
      return true
    }
    if recorded { persist() }
  }

  /// Records a JavaScript error. A fatal one is written before this returns; the process may die next.
  func recordJsError(name: String, message: String, stack: String, fatal: Bool) {
    let report = ObserveClient.jsReport(kind: fatal ? .jsFatal : .jsError, name: name, message: message, stack: stack)
    let recorded: Bool = lock.withLock {
      guard collecting else { return false }
      if fatal { return recordJsFatal(report) }
      let key = ([report.exceptionType ?? ""] + report.frames.prefix(3).map(\.signature)).joined(separator: "|")
      guard jsErrorKeys.count < ObserveClient.maxJsErrors, !jsErrorKeys.contains(key) else { return false }
      jsErrorKeys.insert(key)
      var crash = report
      crash.bundle = sessionBundle ?? .unknown
      return append(.crash, crash: crash)
    }
    guard recorded else { return }
    if fatal { persist() } else { didRecord(uploadAfter: ObserveClient.debounce) }
  }

  /// Must hold `lock`. One fatal JavaScript error per session; marks the session crashed so that the
  /// OS crash report of the same process is not counted twice, also before a bundle was selected.
  @discardableResult
  private func recordJsFatal(_ report: ObserveCrashReport) -> Bool {
    guard collecting, !jsFatalRecorded else { return false }
    jsFatalRecorded = true
    if ring.record(currentSession) == nil {
      rememberSession(sessionBundle ?? .unknown)
    } else if ring.markCrashed(currentSession) {
      generation += 1
    }
    var crash = report
    crash.bundle = sessionBundle ?? .unknown
    return append(.crash, crash: crash)
  }

  private static func jsReport(kind: ObserveCrashKind, name: String, message: String, stack: String) -> ObserveCrashReport {
    let scrubbed = ObserveCrashText.scrub(message)
    return ObserveCrashReport(
      kind: kind, exceptionType: ObserveCrashText.exceptionName(name), message: scrubbed.isEmpty ? nil : scrubbed,
      frames: ObserveCrashText.hermesFrames(stack)
    )
  }

  /// Must hold `lock`. Remembers this process for crash reports delivered by a later launch.
  private func rememberSession(_ bundle: ObserveBundle) {
    ring.add(
      ObserveSessionRecord(
        sessionId: currentSession, pid: pid, startedAt: startedAt, bundle: bundle, appVersion: app.version,
        buildNumber: app.buildNumber, osVersion: app.osVersion, crashed: jsFatalRecorded
      )
    )
    generation += 1
  }

  /// Hands a MetricKit payload (`jsonRepresentation()`) to the I/O queue.
  func receiveDiagnostics(_ payload: Data) {
    ioQueue.async { [self] in processDiagnostics(payload) }
  }

  /// Records the crash, hang, CPU and disk-write diagnostics of a payload once, attributed to the
  /// session that produced them (see `ObserveSessionRing.attribute`). A process that already reported a
  /// fatal JavaScript error gets no second fatal crash. A diagnostic that cannot be attributed keeps
  /// MetricKit's own release and is sent unattributed, under the reporting session's id.
  func processDiagnostics(_ payload: Data) {
    guard let signature = ObserveDiagnostics.payloadSignature(payload) else { return }
    let diagnostics = ObserveDiagnostics.parse(payload, executable: executable, now: clock())
    let recorded: Bool = lock.withLock {
      guard collecting, !seenDiagnostics.contains(signature) else { return false }
      seenDiagnostics.insert(signature)
      generation += 1
      for diagnostic in diagnostics {
        var report = diagnostic.report
        var crashedSession = currentSession
        var match = ring.attribute(
          pid: diagnostic.pid, at: diagnostic.at, appVersion: report.appVersion, buildNumber: report.buildNumber,
          excluding: processSessions
        )
        if let record = match, report.kind.isFatal, !ring.markCrashed(record.sessionId) {
          // With a pid, that process already reported its fatal crash. Without one, the newest session
          // was only a guess and already has a crash: keep this one, unattributed.
          if diagnostic.pid != nil { continue }
          match = nil
        }
        if let record = match {
          crashedSession = record.sessionId
          report.bundle = record.bundle
          report.appVersion = report.appVersion ?? record.appVersion
          report.buildNumber = report.buildNumber ?? record.buildNumber
          report.osVersion = report.osVersion ?? record.osVersion
        } else {
          report.attributed = false
        }
        append(
          .crash, crash: report, eventId: ObserveDigest.eventId(at: diagnostic.at, signature: diagnostic.signature),
          sessionId: crashedSession, at: diagnostic.at
        )
      }
      return true
    }
    if recorded { didRecord(uploadAfter: ObserveClient.afterSelection) }
  }

  func foreground() {
    scheduleUpload(after: ObserveClient.afterForeground)
  }

  func setConsent(_ granted: Bool) {
    let recorded = lock.withLock {
      consentValue = granted ? .granted : .denied
      generation += 1
      if !granted {
        uploadEpoch += 1
        scheduleToken += 1
        scheduledAt = nil
        activeUpload?.cancel()
        activeUpload = nil
        failures = 0
        batchLimit = ObserveUploadPolicy.maxBatchEvents
        nextAllowedAt = 0
        queue.removeAll()
        selectionFailures = []
        ring = ObserveSessionRing()
        seenDiagnostics = ObserveSeenDiagnostics()
      }
      fileLock.withLock {
        do {
          try ensureDirectory()
          try writeAtomically(Data((granted ? "granted" : "denied").utf8), to: file("consent"))
        } catch {
          log("could not store consent: \(error.localizedDescription)")
        }
        if !granted {
          // A write snapshotted before the withdrawal must not bring the events back.
          writtenGeneration = generation
          purgeLocalData()
        }
      }
      guard granted, selected, !sessionRecorded, let bundle = sessionBundle else { return false }
      sessionRecorded = append(.sessionStarted, bundle: bundle)
      if sessionRecorded { rememberSession(bundle) }
      return sessionRecorded
    }
    if recorded { didRecord(uploadAfter: ObserveClient.afterSelection) }
  }

  func queueStats() -> (events: Int, bytes: Int) {
    lock.withLock { (queue.entries.count, queue.bytes) }
  }

  /// Must hold `lock`. Returns false when collection is off.
  @discardableResult
  private func append(
    _ type: ObserveEventType, updateId: String? = nil, attempt: Int? = nil, detail: String? = nil,
    bundle: ObserveBundle? = nil, crash: ObserveCrashReport? = nil, eventId: String? = nil,
    sessionId eventSession: String? = nil, at: Int64? = nil
  ) -> Bool {
    guard collecting else { return false }
    let now = clock()
    let time = at ?? now
    let event = ObserveEvent(
      eventId: eventId ?? ObserveFormat.uuidV7(now: now, random: ObserveFormat.randomBytes(10)),
      sessionId: eventSession ?? currentSession, type: type, at: time, updateId: updateId, attempt: attempt,
      detail: detail, bundle: bundle, crash: crash
    )
    queue.append(ObserveQueueEntry(event), now: now)
    generation += 1
    return true
  }

  private func didRecord(uploadAfter delay: Double) {
    schedulePersist()
    scheduleUpload(after: delay)
  }

  // MARK: Persistence

  private func file(_ name: String) -> URL { directory.appendingPathComponent(name) }

  private func schedulePersist() {
    let schedule = lock.withLock {
      guard !persistScheduled else { return false }
      persistScheduled = true
      return true
    }
    guard schedule else { return }
    ioQueue.async { [self] in
      lock.withLock { persistScheduled = false }
      persist()
    }
  }

  /// Writes the queue, the session ring and the processed diagnostics. Errors are logged and never
  /// thrown: bootstrap must not fail here.
  func persist() {
    let (snapshotGeneration, files, allowed) = lock.withLock {
      (
        generation,
        [
          ("queue", queue.isEmpty ? nil : queue.serialized()),
          ("sessions", ring.records.isEmpty ? nil : ring.serialized()),
          ("diagnostics-seen", seenDiagnostics.signatures.isEmpty ? nil : seenDiagnostics.serialized()),
        ],
        collecting
      )
    }
    fileLock.withLock {
      guard allowed, snapshotGeneration > writtenGeneration else { return }
      do {
        for (name, data) in files {
          if let data {
            try ensureDirectory()
            try writeAtomically(data, to: file(name))
          } else if FileManager.default.fileExists(atPath: file(name).path) {
            try FileManager.default.removeItem(at: file(name))
          }
        }
        writtenGeneration = snapshotGeneration
      } catch {
        log("could not write the event queue: \(error.localizedDescription)")
      }
    }
  }

  /// Must hold `fileLock`.
  private func purgeLocalData() {
    installId = nil
    for name in ["queue", "install-id", "sessions", "diagnostics-seen"] {
      do {
        let path = file(name)
        if FileManager.default.fileExists(atPath: path.path) { try FileManager.default.removeItem(at: path) }
      } catch {
        log("could not remove local observation data: \(error.localizedDescription)")
      }
    }
  }

  /// Must hold `fileLock`.
  private func ensureDirectory() throws {
    guard !FileManager.default.fileExists(atPath: directory.path) else { return }
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    if excludeFromBackup {
      var url = directory
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }
  }

  /// A random install id, separate from NitroOTA's. Must hold `lock` to serialize with withdrawal.
  private func currentInstallId() -> String {
    fileLock.withLock {
      if let installId { return installId }
      let path = file("install-id")
      if let stored = try? String(contentsOf: path, encoding: .utf8)
        .trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), ObserveFormat.isUUID(stored)
      {
        installId = stored
        return stored
      }
      let created = UUID().uuidString.lowercased()
      do {
        try ensureDirectory()
        try writeAtomically(Data(created.utf8), to: path)
      } catch {
        log("could not store the install id: \(error.localizedDescription)")
      }
      installId = created
      return created
    }
  }

  // MARK: Upload

  /// Uploads in the background and reports whether the queue is empty afterwards.
  func flush(_ completion: @escaping (Bool) -> Void) {
    let epoch = lock.withLock { collecting ? uploadEpoch : nil }
    uploadQueue.async { [self] in completion(epoch.map { drain(epoch: $0) } ?? false) }
  }

  func scheduleUpload(after seconds: Double, epoch: Int? = nil) {
    guard scheduling else { return }
    let now = clock()
    let scheduled: (token: Int, epoch: Int, delay: Double)? = lock.withLock {
      guard collecting, epoch == nil || epoch == uploadEpoch else { return nil }
      let target = max(now + Int64(seconds * 1000), nextAllowedAt)
      // An earlier timer still covers this request unless a backoff now starts after it.
      if let scheduledAt, scheduledAt <= target, scheduledAt >= nextAllowedAt { return nil }
      scheduledAt = target
      scheduleToken += 1
      return (scheduleToken, uploadEpoch, Double(target - now) / 1000)
    }
    guard let scheduled else { return }
    uploadQueue.asyncAfter(deadline: .now() + scheduled.delay) { [self] in
      let current = lock.withLock {
        guard scheduleToken == scheduled.token else { return false }
        scheduledAt = nil
        return true
      }
      if current { _ = drain(epoch: scheduled.epoch) }
    }
  }

  /// Sends batches until the queue is empty or an upload must wait. Runs on the upload queue, so
  /// only one request is ever in flight.
  func drain() -> Bool { drain(epoch: lock.withLock { uploadEpoch }) }

  private func drain(epoch: Int) -> Bool {
    for _ in 0..<200 {
      let pending: (upload: ObserveUpload, batch: [ObserveQueueEntry], limit: Int, failures: Int)? = lock.withLock {
        let now = clock()
        guard collecting, epoch == uploadEpoch, now >= nextAllowedAt else { return nil }
        queue.prune(now: now)
        guard !queue.isEmpty else { return nil }
        let installId = currentInstallId()
        let overhead = ObserveEnvelope.json(app: app, installId: installId, sentAt: now, events: []).utf8.count
        let batch = queue.batch(maxEvents: batchLimit, maxBytes: ObserveUploadPolicy.maxBatchBytes, overhead: overhead)
        guard !batch.isEmpty else { return nil }
        let body = ObserveEnvelope.json(app: app, installId: installId, sentAt: now, events: batch.map(\.json))
        let upload = transport(configuration.ingestURL, configuration.ingestKey, Data(body.utf8))
        activeUpload = upload
        return (upload, batch, batchLimit, failures)
      }
      guard let pending else { return lock.withLock { collecting && epoch == uploadEpoch && queue.isEmpty } }
      let response = pending.upload.awaitResponse()
      let outcome = ObserveUploadPolicy.outcome(
        status: response.status, retryAfter: response.retryAfter, batchCount: pending.batch.count,
        batchLimit: pending.limit, failures: pending.failures, random: random()
      )
      let current = lock.withLock {
        guard epoch == uploadEpoch else { return false }
        activeUpload = nil
        if outcome.removeBatch {
          queue.remove(Set(pending.batch.map(\.eventId)))
          generation += 1
        }
        failures = outcome.failures
        batchLimit = outcome.batchLimit
        if let delay = outcome.retryAfter { nextAllowedAt = clock() + Int64(delay * 1000) }
        return true
      }
      guard current else { return false }
      if outcome.removeBatch { schedulePersist() }
      if let delay = outcome.retryAfter {
        if let status = response.status {
          log("upload deferred after HTTP \(status)")
        } else {
          log("upload deferred after a network error")
        }
        scheduleUpload(after: delay, epoch: epoch)
        return false
      }
    }
    return lock.withLock { queue.isEmpty }
  }

  /// Waits for scheduled writes; for tests.
  func waitForWrites() {
    ioQueue.sync {}
  }
}

private func writeAtomically(_ bytes: Data, to destination: URL) throws {
  let temp = destination.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".tmp")
  defer { try? FileManager.default.removeItem(at: temp) }
  guard FileManager.default.createFile(atPath: temp.path, contents: nil) else {
    throw CocoaError(.fileWriteUnknown)
  }
  let handle = try FileHandle(forWritingTo: temp)
  do {
    try handle.write(contentsOf: bytes)
    try handle.synchronize()
    try handle.close()
  } catch {
    try? handle.close()
    throw error
  }
  guard rename(temp.path, destination.path) == 0 else {
    throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
  }
}
