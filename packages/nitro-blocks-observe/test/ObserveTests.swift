import Foundation

private var checks = 0
private var failures = 0

private func expect(_ condition: @autoclosure () -> Bool, _ message: String, line: Int = #line) {
  checks += 1
  if !condition() {
    failures += 1
    FileHandle.standardError.write(Data("FAIL line \(line): \(message)\n".utf8))
  }
}

private let updateA = "019a0000-0000-7000-8000-00000000000a"
private let updateB = "019a0000-0000-7000-8000-00000000000b"
private let digest = String(repeating: "ab", count: 32)
private let day: Int64 = 24 * 60 * 60 * 1000

private func json(_ text: String) -> [String: Any] {
  (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] ?? [:]
}

private func entry(_ type: ObserveEventType, at: Int64, padding: Int = 0) -> ObserveQueueEntry {
  let id = ObserveFormat.uuidV7(now: at, random: ObserveFormat.randomBytes(10))
  let event = ObserveEvent(
    eventId: id, sessionId: id, type: type, at: at, detail: padding > 0 ? String(repeating: "x", count: padding) : nil
  )
  return ObserveQueueEntry(event)
}

private final class FakeServer {
  var responses: [ObserveResponse] = []
  var bodies: [[String: Any]] = []
  var keys: [String] = []
  var urls: [URL] = []

  func transport(url: URL, key: String, body: Data) -> ObserveResponse {
    urls.append(url)
    keys.append(key)
    bodies.append((try? JSONSerialization.jsonObject(with: body)) as? [String: Any] ?? [:])
    return responses.isEmpty ? ObserveResponse(status: 202, retryAfter: nil) : responses.removeFirst()
  }

  var events: [[String: Any]] { bodies.flatMap { $0["events"] as? [[String: Any]] ?? [] } }
}

private final class Clock {
  var now: Int64 = 1_780_000_000_000
}

private let app = ObserveAppInfo.make(
  appId: "com.example.nitroui", platform: "ios", version: "1.2.3", buildNumber: "45",
  runtimeFingerprint: digest, channel: "production", osVersion: "26.5", model: "iPhone17,1"
)!

private func configuration(requireConsent: Bool) -> ObserveConfiguration {
  ObserveConfiguration.make(
    endpoint: "https://cloud.example.com/base/", ingestKey: "nik_testkey0123456789", requireConsent: requireConsent,
    testOnlyLoopback: false, loopbackHost: nil
  )!
}

private func makeClient(
  _ directory: URL, server: FakeServer, clock: Clock, requireConsent: Bool = false, pid: Int32 = 4242
) -> ObserveClient {
  ObserveClient(
    configuration: configuration(requireConsent: requireConsent), app: app, directory: directory,
    excludeFromBackup: false, clock: { clock.now }, random: { 0.5 }, scheduling: false, log: { _ in },
    pid: pid, executable: "NitroUI",
    transport: { url, key, body in
      let response = server.transport(url: url, key: key, body: body)
      return ObserveUpload(awaitResponse: { response }, cancel: {})
    }
  )
}

private func files(_ directory: URL) -> [String] {
  ((try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []).sorted()
}

@main
struct ObserveTests {
  static func main() throws {
    let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    let sample = CommandLine.arguments.count > 2 ? URL(fileURLWithPath: CommandLine.arguments[2]) : nil
    formats()
    configurationRules()
    mapping()
    queueCaps()
    backoff()
    try envelopeShape(root.appendingPathComponent("envelope"), sample: sample)
    sessionOrdering(root.appendingPathComponent("ordering"))
    uploadResponses(root.appendingPathComponent("upload"))
    try consent(root.appendingPathComponent("consent"))
    withdrawalDuringUpload(root.appendingPathComponent("withdrawal"))
    launchFailure(root.appendingPathComponent("failure"))
    crashText()
    diagnosticsParsing()
    diagnosticsAttribution(root.appendingPathComponent("diagnostics"))
    javaScriptErrors(root.appendingPathComponent("javascript"))
    crashConsent(root.appendingPathComponent("crash-consent"))
    deepCallStack()
    diagnosticsWithoutSession(root.appendingPathComponent("diagnostics-unknown"))
    reloadStartsSession(root.appendingPathComponent("reload"))
    fatalBeforeSelection(root.appendingPathComponent("fatal-before-selection"))
    crashBatches(root.appendingPathComponent("crash-batches"))
    print("nitro-observe Swift: \(checks - failures)/\(checks) checks passed")
    if failures > 0 { exit(1) }
  }

  static func formats() {
    expect(ObserveFormat.timestamp(0) == "1970-01-01T00:00:00.000Z", "epoch timestamp")
    expect(ObserveFormat.timestamp(1_780_000_000_123) == "2026-05-28T20:26:40.123Z", "timestamp")
    expect(ObserveFormat.timestamp(951_782_400_000) == "2000-02-29T00:00:00.000Z", "leap day")
    let id = ObserveFormat.uuidV7(now: 1_780_000_000_123, random: ObserveFormat.randomBytes(10))
    expect(ObserveFormat.isUUIDv7(id), "uuid v7 format \(id)")
    expect(id.hasPrefix("019e"), "uuid v7 carries the time \(id)")
    expect(ObserveFormat.isUUID(UUID().uuidString.lowercased()), "install id format")
    expect(ObserveFormat.updateId(updateA.uppercased()) == updateA, "update ids are lowercased")
    expect(ObserveFormat.updateId("not-an-id") == nil, "invalid update id")
    expect(ObserveFormat.versionToken("1.0 (beta)") == "1.0beta", "version token")
    expect(ObserveFormat.versionToken("") == "0", "empty version")
    expect(ObserveFormat.osVersion(major: 26, minor: 5) == "26.5", "os version")
    expect(ObserveJSON.quote("a\"b\\c\nd\u{1}") == "\"a\\\"b\\\\c\\nd\\u0001\"", "string escaping")
  }

  static func configurationRules() {
    let valid = ObserveConfiguration.parse(
      Data(#"{"endpoint":"https://cloud.example.com/","ingestKey":"nik_testkey0123456789","requireConsent":true}"#.utf8),
      loopbackHost: nil
    )
    expect(valid?.ingestURL.absoluteString == "https://cloud.example.com/v1/ingest/events", "ingest URL")
    expect(valid?.requireConsent == true, "requireConsent")
    let defaults = ObserveConfiguration.parse(
      Data(#"{"endpoint":"https://cloud.example.com","ingestKey":"nik_testkey0123456789"}"#.utf8), loopbackHost: nil
    )
    expect(defaults?.requireConsent == false, "requireConsent defaults to false")
    func parse(_ endpoint: String, key: String = "nik_testkey0123456789", loopback: Bool, host: String?) -> Bool {
      ObserveConfiguration.make(
        endpoint: endpoint, ingestKey: key, requireConsent: false, testOnlyLoopback: loopback, loopbackHost: host
      ) != nil
    }
    expect(!parse("http://cloud.example.com", loopback: true, host: "127.0.0.1"), "plain http is refused")
    expect(parse("http://127.0.0.1:28790", loopback: true, host: "127.0.0.1"), "simulator loopback")
    expect(!parse("http://127.0.0.1:28790", loopback: false, host: "127.0.0.1"), "loopback needs testOnlyLoopback")
    expect(!parse("http://127.0.0.1:28790", loopback: true, host: nil), "loopback only on the simulator")
    expect(!parse("http://10.0.2.2:28790", loopback: true, host: "127.0.0.1"), "only the platform loopback")
    expect(!parse("https://cloud.example.com?x=1", loopback: false, host: nil), "query refused")
    expect(!parse("https://user:pw@cloud.example.com", loopback: false, host: nil), "credentials refused")
    expect(!parse("https://cloud.example.com", key: "secret", loopback: false, host: nil), "bad key refused")
    expect(
      ObserveConfiguration.parse(Data(#"{"endpoint":"https://a.b","ingestKey":"nik_testkey0123456789","requireConsent":"yes"}"#.utf8), loopbackHost: nil) == nil,
      "requireConsent must be a boolean"
    )
    expect(ObserveConfiguration.parse(Data("not json".utf8), loopbackHost: nil) == nil, "invalid JSON")
  }

  static func mapping() {
    func map(_ type: String, _ id: String? = updateA, _ detail: String? = nil) -> ObserveNoticeEvent? {
      ObserveMapping.notice(type: type, updateId: id, detail: detail)
    }
    expect(map("checked") == ObserveNoticeEvent(type: .otaOffered, updateId: updateA), "checked with id")
    expect(map("checked", nil) == nil, "checked without id is ignored")
    expect(map("staged") == ObserveNoticeEvent(type: .otaStaged, updateId: updateA), "staged")
    expect(map("launchStarted", updateA, "2") == ObserveNoticeEvent(type: .otaExecuted, updateId: updateA, attempt: 2), "attempt")
    expect(map("launchStarted", updateA, "500")?.attempt == 100, "attempt is capped")
    expect(map("ready") == ObserveNoticeEvent(type: .otaReady, updateId: updateA), "ready")
    expect(map("rejected", updateA, "quarantined")?.detail == "quarantined", "plain code")
    expect(map("rejected", nil, "NitroOTA: wrong-key")?.detail == "wrong-key", "localized NitroOTA code")
    expect(map("rejected", nil, "network")?.detail == "network", "network code")
    expect(map("rejected", nil, "The Internet connection appears to be offline.")?.detail == "other", "free text")
    expect(map("rejected", nil, "NitroOTA: something-new")?.detail == "other", "unknown code")
    expect(map("rolledBack", updateA, "attempt-limit") == ObserveNoticeEvent(type: .otaRolledBack, updateId: updateA, detail: "attempt-limit"), "rolled back")
    expect(map("rolledBack", updateA, "launch-failed")?.detail == "launch-failed", "launch failed")
    expect(map("downloadProgress") == nil, "progress ignored")
    expect(map("foreground", nil) == nil, "foreground ignored")
    expect(map("staged", "garbage")?.updateId == nil, "invalid update id is omitted")
  }

  static func queueCaps() {
    let now: Int64 = 1_780_000_000_000
    let offered = entry(.otaOffered, at: now - 5_000, padding: 300)
    let staged = entry(.otaStaged, at: now - 4_000, padding: 300)
    let ready = entry(.otaReady, at: now - 6_000, padding: 300)
    let failed = entry(.launchFailed, at: now - 7_000, padding: 300)
    // Room for these four events and less than one more.
    let limit = [offered, staged, ready, failed].reduce(0) { $0 + $1.bytes } + 50
    var queue = ObserveQueue(byteLimit: limit)
    for item in [offered, staged, ready, failed] { queue.append(item, now: now) }
    expect(queue.entries.count == 4, "four events fit")
    queue.append(entry(.otaRejected, at: now, padding: 300), now: now)
    expect(!queue.entries.contains(offered), "the oldest low-priority event goes first")
    expect(queue.entries.contains(staged), "a newer low-priority event stays")
    expect(queue.bytes <= limit, "byte cap")
    queue.append(entry(.otaRolledBack, at: now, padding: 300), now: now)
    expect(!queue.entries.contains(staged), "low priority before medium")
    expect(queue.entries.contains(ready) && queue.entries.contains(failed), "higher priorities stay")
    queue.append(entry(.launchFallback, at: now, padding: 300), now: now)
    expect(!queue.entries.contains(ready), "medium before high")
    expect(queue.entries.contains(failed), "high priority stays")
    expect(queue.bytes == queue.entries.reduce(0) { $0 + $1.bytes }, "byte accounting")

    var aged = ObserveQueue()
    aged.append(entry(.launchFailed, at: now - 8 * day), now: now - 8 * day)
    aged.append(entry(.otaOffered, at: now - 6 * day), now: now - 6 * day)
    aged.prune(now: now)
    expect(aged.entries.count == 1 && aged.entries[0].type == .otaOffered, "events older than seven days are dropped")
    let reloaded = ObserveQueue.load(aged.serialized(), now: now + 2 * day)
    expect(reloaded.entries.isEmpty, "expiry also applies on load")
    let round = ObserveQueue.load(aged.serialized(), now: now)
    expect(round.entries == aged.entries && round.bytes == aged.bytes, "serialization round trip")
    expect(ObserveQueue.load(Data("garbage\n1\tx\n".utf8), now: now).entries.isEmpty, "foreign file ignored")

    var big = ObserveQueue()
    for index in 0..<120 { big.append(entry(.otaReady, at: now + Int64(index), padding: 1_400), now: now) }
    let batch = big.batch(maxEvents: 50, maxBytes: ObserveUploadPolicy.maxBatchBytes, overhead: 300)
    let size = 300 + batch.reduce(0) { $0 + $1.json.utf8.count } + batch.count - 1
    expect(batch.count < 50 && size <= ObserveUploadPolicy.maxBatchBytes, "batch byte cap (\(batch.count), \(size))")
    expect(big.batch(maxEvents: 5, maxBytes: 1_000_000, overhead: 0).count == 5, "batch event cap")
    expect(batch.first == big.entries.first, "batches start with the oldest event")
  }

  static func backoff() {
    expect(ObserveUploadPolicy.backoff(failures: 1, random: 1) == 5, "first retry at most 5 s")
    expect(ObserveUploadPolicy.backoff(failures: 1, random: 0) == 2.5, "jitter lower bound")
    expect(ObserveUploadPolicy.backoff(failures: 2, random: 1) == 10, "doubles")
    expect(ObserveUploadPolicy.backoff(failures: 5, random: 1) == 80, "fifth retry")
    expect(ObserveUploadPolicy.backoff(failures: 30, random: 1) == 1800, "capped at 30 min")
    expect(ObserveUploadPolicy.backoff(failures: 30, random: 0) == 900, "jitter at cap")
    func outcome(_ status: Int?, retry: Double? = nil, count: Int = 10, limit: Int = 50, failures: Int = 0)
      -> ObserveUploadOutcome
    {
      ObserveUploadPolicy.outcome(
        status: status, retryAfter: retry, batchCount: count, batchLimit: limit, failures: failures, random: 1
      )
    }
    expect(outcome(202, failures: 3) == ObserveUploadOutcome(removeBatch: true, failures: 0, batchLimit: 50, retryAfter: nil), "202")
    expect(outcome(400).removeBatch && outcome(400).retryAfter == nil, "400 drops the batch")
    expect(outcome(413, count: 10) == ObserveUploadOutcome(removeBatch: false, failures: 0, batchLimit: 5, retryAfter: nil), "413 halves")
    expect(outcome(413, count: 1).removeBatch, "413 with one event drops it")
    expect(outcome(401) == ObserveUploadOutcome(removeBatch: false, failures: 1, batchLimit: 50, retryAfter: 1800), "401 waits the maximum")
    expect(outcome(403).retryAfter == 1800, "403 waits the maximum")
    expect(outcome(429, retry: 42).retryAfter == 42, "429 honors Retry-After")
    expect(outcome(429, retry: 999_999).retryAfter == 1800, "Retry-After is capped")
    expect(outcome(429).retryAfter == 5, "429 without Retry-After backs off")
    expect(outcome(503, failures: 2).retryAfter == 20 && !outcome(503).removeBatch, "5xx backs off")
    expect(outcome(nil, failures: 1).retryAfter == 10, "network error backs off")
    expect(outcome(202, limit: 6).batchLimit == 12, "success grows a reduced batch")
    expect(ObserveUploadPolicy.parseRetryAfter(" 120 ") == 120, "Retry-After seconds")
    expect(ObserveUploadPolicy.parseRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT") == nil, "Retry-After date")
  }

  static func envelopeShape(_ directory: URL, sample: URL?) throws {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock)
    client.recordOtaNotice(type: "checked", updateId: updateB, detail: nil)
    client.bundleSelected(updateId: updateA, sha256: digest)
    client.recordOtaNotice(type: "launchStarted", updateId: updateA, detail: "1")
    client.recordOtaNotice(type: "rejected", updateId: nil, detail: "NitroOTA: http")
    expect(client.drain(), "drain empties the queue")
    expect(server.urls.first?.absoluteString == "https://cloud.example.com/base/v1/ingest/events", "ingest path")
    expect(server.keys.first == "nik_testkey0123456789", "ingest key header value")
    guard let body = server.bodies.first else { return expect(false, "no request") }
    expect(Set(body.keys) == ["schema", "sdk", "app", "device", "installId", "sentAt", "events"], "envelope keys \(body.keys)")
    expect(body["schema"] as? Int == 2, "schema")
    let sdk = body["sdk"] as? [String: String]
    expect(sdk == ["name": "nitro-observe", "version": "0.2.0"], "sdk")
    let appObject = body["app"] as? [String: String] ?? [:]
    expect(
      appObject == [
        "appId": "com.example.nitroui", "platform": "ios", "version": "1.2.3", "buildNumber": "45",
        "runtimeFingerprint": digest, "channel": "production",
      ], "app \(appObject)"
    )
    expect(body["device"] as? [String: String] == ["osVersion": "26.5", "model": "iPhone17,1"], "device")
    expect(ObserveFormat.isUUID(body["installId"] as? String ?? ""), "install id")
    expect(body["sentAt"] as? String == ObserveFormat.timestamp(clock.now), "sentAt")
    let events = server.events
    expect(events.map { $0["type"] as? String } == ["ota_offered", "session_started", "ota_executed", "ota_rejected"], "event order")
    for event in events {
      let allowed: Set<String> = ["eventId", "sessionId", "type", "at", "updateId", "attempt", "detail", "bundle"]
      expect(Set(event.keys).isSubset(of: allowed), "event keys \(event.keys)")
      expect(event["sessionId"] as? String == client.sessionId, "session id")
      expect(ObserveFormat.isUUIDv7(event["eventId"] as? String ?? ""), "event id")
    }
    expect(events[1]["bundle"] as? [String: String] == ["source": "ota", "updateId": updateA, "sha256": digest], "bundle")
    expect(events[2]["attempt"] as? Int == 1, "attempt")
    expect(events[3]["detail"] as? String == "http" && events[3]["updateId"] == nil, "detail")
    let installFile = directory.appendingPathComponent("install-id")
    expect((try? String(contentsOf: installFile, encoding: .utf8)) == body["installId"] as? String, "install id persisted")
    if let sample {
      let raw = ObserveEnvelope.json(
        app: app, installId: body["installId"] as! String, sentAt: clock.now,
        events: [
          ObserveEvent(eventId: ObserveFormat.uuidV7(now: clock.now, random: ObserveFormat.randomBytes(10)), sessionId: client.sessionId, type: .sessionStarted, at: clock.now, bundle: ObserveBundle(updateId: nil, sha256: digest)).json,
          ObserveEvent(eventId: ObserveFormat.uuidV7(now: clock.now, random: ObserveFormat.randomBytes(10)), sessionId: client.sessionId, type: .otaExecuted, at: clock.now, updateId: updateA, attempt: 2).json,
          ObserveEvent(eventId: ObserveFormat.uuidV7(now: clock.now, random: ObserveFormat.randomBytes(10)), sessionId: client.sessionId, type: .launchFallback, at: clock.now, updateId: updateB, detail: "invalid-bundle").json,
        ] + crashSamples(directory.deletingLastPathComponent().appendingPathComponent("samples"), clock: clock)
      )
      try Data(raw.utf8).write(to: sample)
    }
  }

  static func sessionOrdering(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock)
    client.recordOtaNotice(type: "rolledBack", updateId: updateB, detail: "attempt-limit")
    client.recordOtaNotice(type: "rejected", updateId: updateA, detail: "invalid-bundle")
    client.bundleSelected(updateId: nil, sha256: nil)
    client.recordOtaNotice(type: "rejected", updateId: nil, detail: "network")
    _ = client.drain()
    let events = server.events
    expect(
      events.map { $0["type"] as? String } == [
        "ota_rolled_back", "ota_rejected", "session_started", "launch_fallback", "launch_fallback", "ota_rejected",
      ], "ordering \(events.map { $0["type"] as? String ?? "" })"
    )
    expect(events[2]["bundle"] as? [String: String] == ["source": "embedded"], "embedded bundle")
    expect(events[3]["updateId"] as? String == updateB && events[3]["detail"] as? String == "attempt-limit", "first fallback")
    expect(events[4]["updateId"] as? String == updateA && events[4]["detail"] as? String == "invalid-bundle", "second fallback")
  }

  static func uploadResponses(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock)
    for index in 0..<60 {
      client.recordOtaNotice(type: "staged", updateId: updateA, detail: nil)
      clock.now += Int64(index)
    }
    server.responses = [ObserveResponse(status: 503, retryAfter: nil)]
    expect(!client.drain(), "5xx keeps the events")
    expect(client.queueStats().events == 60, "nothing removed after 5xx")
    expect(!client.drain(), "backoff blocks the next upload")
    expect(server.bodies.count == 1, "no request during backoff")
    clock.now += 6_000
    server.responses = [ObserveResponse(status: 413, retryAfter: nil), ObserveResponse(status: 400, retryAfter: nil)]
    expect(client.drain(), "413 then 400 then 202 drains")
    let counts = server.bodies.map { ($0["events"] as? [Any])?.count ?? 0 }
    expect(counts == [50, 50, 25, 25, 10], "batch sizes \(counts)")
    expect(client.queueStats().events == 0, "queue empty")
    client.waitForWrites()
    expect(!files(directory).contains("queue"), "empty queue file removed")

    client.recordOtaNotice(type: "ready", updateId: updateA, detail: nil)
    server.responses = [ObserveResponse(status: 401, retryAfter: nil)]
    expect(!client.drain(), "401 keeps the events")
    clock.now += 29 * 60 * 1000
    expect(!client.drain() && server.bodies.count == 6, "401 waits thirty minutes")
    clock.now += 60 * 1000
    server.responses = [ObserveResponse(status: 429, retryAfter: 120)]
    expect(!client.drain(), "429")
    clock.now += 119_000
    expect(!client.drain() && server.bodies.count == 7, "429 honors Retry-After")
    clock.now += 1_000
    expect(client.drain() && client.queueStats().events == 0, "accepted after Retry-After")
  }

  static func consent(_ root: URL) throws {
    let server = FakeServer()
    let clock = Clock()
    let directory = root.appendingPathComponent("required")
    let client = makeClient(directory, server: server, clock: clock, requireConsent: true)
    expect(client.consent == .unset, "consent starts unset")
    client.recordOtaNotice(type: "rolledBack", updateId: updateB, detail: "attempt-limit")
    client.bundleSelected(updateId: updateA, sha256: digest)
    client.launchFailed()
    client.persist()
    client.waitForWrites()
    expect(client.queueStats().events == 0, "nothing recorded without consent")
    expect(!client.drain() && server.bodies.isEmpty, "nothing uploaded without consent")
    expect(!FileManager.default.fileExists(atPath: directory.path), "no files without consent")

    client.setConsent(true)
    expect(client.consent == .granted, "granted")
    expect(client.queueStats().events == 1, "granting records the running session")
    client.recordOtaNotice(type: "ready", updateId: updateA, detail: nil)
    client.waitForWrites()
    expect(files(directory) == ["consent", "queue", "sessions"], "queue written after consent \(files(directory))")
    expect(client.drain(), "uploads after consent")
    expect(server.events.map { $0["type"] as? String } == ["session_started", "ota_ready"], "no events from before consent")
    client.recordOtaNotice(type: "ready", updateId: updateA, detail: nil)
    client.waitForWrites()
    client.setConsent(false)
    client.waitForWrites()
    expect(client.consent == .denied, "denied")
    expect(client.queueStats().events == 0, "queue cleared")
    expect(files(directory) == ["consent"], "queue and install id deleted \(files(directory))")
    expect((try? String(contentsOf: directory.appendingPathComponent("consent"), encoding: .utf8)) == "denied", "consent persisted")
    client.recordOtaNotice(type: "ready", updateId: updateA, detail: nil)
    expect(client.queueStats().events == 0, "nothing recorded after withdrawal")

    try Data("old queue".utf8).write(to: directory.appendingPathComponent("queue"))
    try Data(UUID().uuidString.utf8).write(to: directory.appendingPathComponent("install-id"))
    let reopened = makeClient(directory, server: server, clock: clock, requireConsent: true)
    expect(reopened.consent == .denied, "consent survives restart")
    expect(files(directory) == ["consent"], "restart finishes an interrupted withdrawal")
    expect(reopened.sessionId != client.sessionId, "new session per process")

    let optional = root.appendingPathComponent("optional")
    let collecting = makeClient(optional, server: server, clock: clock)
    collecting.recordOtaNotice(type: "staged", updateId: updateA, detail: nil)
    expect(collecting.consent == .unset && collecting.queueStats().events == 1, "collects by default without requireConsent")
    collecting.setConsent(false)
    collecting.recordOtaNotice(type: "staged", updateId: updateA, detail: nil)
    expect(collecting.queueStats().events == 0, "denial also stops a default collection")
  }

  static func withdrawalDuringUpload(_ directory: URL) {
    let entered = DispatchSemaphore(value: 0)
    let cancelled = DispatchSemaphore(value: 0)
    let releaseResponse = DispatchSemaphore(value: 0)
    let firstFinished = DispatchSemaphore(value: 0)
    let queuedFinished = DispatchSemaphore(value: 0)
    let deniedFinished = DispatchSemaphore(value: 0)
    let server = FakeServer()
    let clock = Clock()
    let client = ObserveClient(
      configuration: configuration(requireConsent: true), app: app, directory: directory,
      excludeFromBackup: false, clock: { clock.now }, random: { 0.5 }, scheduling: false, log: { _ in },
      transport: { url, key, body in
        let first = server.bodies.isEmpty
        let response = server.transport(url: url, key: key, body: body)
        return ObserveUpload(awaitResponse: {
          guard first else { return response }
          entered.signal()
          _ = releaseResponse.wait(timeout: .now() + 5)
          // A response racing with cancellation must never install backoff for the next consent.
          return ObserveResponse(status: 429, retryAfter: 120)
        }, cancel: { cancelled.signal() })
      }
    )
    client.setConsent(true)
    client.recordOtaNotice(type: "staged", updateId: updateA, detail: nil)
    client.waitForWrites()
    client.flush { _ in firstFinished.signal() }
    guard entered.wait(timeout: .now() + 5) == .success else { return expect(false, "upload started") }
    let oldInstallId = server.bodies.first?["installId"] as? String
    client.flush { _ in queuedFinished.signal() }

    client.setConsent(false)
    expect(cancelled.wait(timeout: .now() + 1) == .success, "withdrawal cancels the in-flight transport")
    expect(client.queueStats().events == 0 && files(directory) == ["consent"], "withdrawal wipes queue and id")
    client.flush { _ in deniedFinished.signal() }
    client.setConsent(true)
    client.recordOtaNotice(type: "ready", updateId: updateB, detail: nil)
    releaseResponse.signal()
    let drainFinished = firstFinished.wait(timeout: .now() + 5) == .success
    let staleFlushFinished = queuedFinished.wait(timeout: .now() + 5) == .success
    let deniedFlushFinished = deniedFinished.wait(timeout: .now() + 5) == .success
    guard drainFinished, staleFlushFinished, deniedFlushFinished else { return expect(false, "old flushes finish") }
    client.waitForWrites()
    expect(server.bodies.count == 1, "an old pending flush cannot send after regrant")
    expect(!files(directory).contains("install-id"), "old flushes cannot recreate the install id")
    expect(client.drain(), "old response does not delay a newly authorized upload")
    expect(server.bodies.last?["installId"] as? String != oldInstallId, "new consent gets a new install id")
    expect(server.events.last?["updateId"] as? String == updateB, "only new events are sent under new consent")
  }

  static func launchFailure(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock)
    client.bundleSelected(updateId: updateA, sha256: digest)
    client.recordOtaNotice(type: "rolledBack", updateId: updateA, detail: "launch-failed")
    client.launchFailed()
    // No waitForWrites: launchFailed writes before returning.
    let data = (try? Data(contentsOf: directory.appendingPathComponent("queue"))) ?? Data()
    let loaded = ObserveQueue.load(data, now: clock.now)
    expect(loaded.entries.map(\.type) == [.sessionStarted, .otaRolledBack, .launchFailed], "queue on disk \(loaded.entries.map(\.type))")
    let failed = json(loaded.entries.last?.json ?? "")
    expect(failed["updateId"] as? String == updateA, "launch_failed carries the running update")
    let restarted = makeClient(directory, server: server, clock: clock)
    expect(restarted.queueStats().events == 3, "the next process uploads them")
    expect(restarted.drain() && server.events.count == 3, "uploaded by the next process")
  }

  static func crashText() {
    let scrubbed = ObserveCrashText.scrub(
      "User ana@example.com 4111111111111111 failed https://api.example/v1?token=x id 0b9a2c7e-6a57-4c0b-9f1e-3d3c0b3b9d11 /Users/someone/x\nnext"
    )
    expect(scrubbed == "User [email] [n] failed https://api.example/v1?[query] id [id] /Users/~/x next", "scrub \(scrubbed)")
    expect(ObserveCrashText.scrub(String(repeating: "x", count: 1000)).utf16.count == 300, "message cap")
    expect(ObserveCrashText.scrub("Error code 404") == "Error code 404", "short numbers stay")
    expect(ObserveCrashText.scrub("password: hunter2 ok") == "password: [redacted] ok", "secrets")
    let frames = ObserveCrashText.hermesFrames(
      [
        "Error: boom",
        "    at inner (address at file:///var/containers/Bundle/Application/0B9A/NitroUI.app/main.hbc:1:772060)",
        "    at anonymous (native)",
        "    at outer (main.js:12:3)",
        "    at address at /data/user/0/dev.example/files/main.hbc:1:10",
        "garbage",
      ].joined(separator: "\n")
    )
    expect(
      frames == [
        ObserveCrashFrame(type: "js", function: "inner", file: "main.hbc", line: 1, column: 772060),
        ObserveCrashFrame(type: "js", function: "anonymous"),
        ObserveCrashFrame(type: "js", function: "outer", file: "main.js", line: 12, column: 3),
        ObserveCrashFrame(type: "js", file: "main.hbc", line: 1, column: 10),
      ], "hermes frames \(frames)"
    )
    let many = Array(repeating: "at f (main.hbc:1:1)", count: 100).joined(separator: "\n")
    expect(ObserveCrashText.hermesFrames(many).count == 64, "frame cap")
    expect(ObserveCrashText.exceptionName("TypeError") == "TypeError", "error name")
    expect(ObserveCrashText.exceptionName("Ana's error") == "Error", "free-text name")
    let described = ObserveCrashText.describe("Could not start\nTypeError: x is undefined\n    at f (main.hbc:1:2)")
    expect(described.name == "TypeError" && described.message == "x is undefined", "describe \(described)")
    expect(ObserveCrashText.describe("RuntimeError(message: \"boom\")") == ("Error", "RuntimeError(message: \"boom\")"), "describe fallback")
    expect(ObserveFormat.deviceModel("iPhone16,2") == "iPhone16,2", "model")
    expect(ObserveFormat.deviceModel("  Pixel 7a\n") == "Pixel 7a", "model trimmed")
    expect(ObserveFormat.deviceModel("📱") == nil, "empty model")
    expect(ObserveDiagnostics.osVersion("iPhone OS 26.5 (23F79)") == "26.5", "metric kit os version")
  }

  static func diagnosticsParsing() {
    let reports = ObserveDiagnostics.parse(Data(metricKitPayload(pid: 77).utf8), executable: "NitroUI", now: Clock().now)
    expect(reports.map(\.report.kind) == [.nativeCrash, .hang, .cpuException, .diskException], "kinds \(reports.map(\.report.kind))")
    guard reports.count == 4 else { return }
    let crash = reports[0]
    expect(crash.pid == 77, "pid")
    expect(crash.at == 1_779_999_960_000, "payload end time \(crash.at)")
    expect(crash.report.exceptionType == "NSInvalidArgumentException", "objc exception name")
    expect(crash.report.exceptionCode == "KERN_INVALID_ADDRESS" && crash.report.signal == "SIGSEGV", "code and signal")
    expect(crash.report.message == "unrecognized selector for [email]", "scrubbed reason \(crash.report.message ?? "")")
    // MetricKit's root frame is the innermost one; each `subFrames` holds its caller, down to dyld.
    expect(
      crash.report.frames == [
        ObserveCrashFrame(type: "native", image: "libsystem_kernel.dylib", offset: 37, inApp: false),
        ObserveCrashFrame(type: "native", image: "libsystem_pthread.dylib", offset: 26, inApp: false),
        ObserveCrashFrame(type: "native", image: "libsystem_c.dylib", offset: 117, inApp: false),
        ObserveCrashFrame(type: "native", image: "NitroUI", offset: 1234, inApp: true),
        ObserveCrashFrame(type: "native", image: "UIKitCore", offset: 99, inApp: false),
        ObserveCrashFrame(type: "native", image: "NitroUI", offset: 5000, inApp: true),
        ObserveCrashFrame(type: "native", image: "dyld", offset: 88416, inApp: false),
      ], "attributed thread frames, innermost first \(crash.report.frames)"
    )
    expect(crash.report.appVersion == "1.2.3" && crash.report.buildNumber == "45" && crash.report.osVersion == "26.4", "release")
    expect(reports[1].report.exceptionType == "Hang" && reports[1].pid == nil, "hang")
    expect(reports[2].report.exceptionType == "CPUException", "cpu")
    let plain = ObserveDiagnostics.parse(Data(metricKitPayload(pid: nil, objc: false).utf8), executable: nil, now: 0)
    expect(plain.first?.report.exceptionType == "EXC_BAD_ACCESS", "mach exception name")
    expect(plain.first?.at == 0, "time never after now")
    expect(ObserveDiagnostics.parse(Data("[]".utf8), executable: nil, now: 0).isEmpty, "foreign JSON")
    let again = ObserveDiagnostics.parse(Data(metricKitPayload(pid: 77).utf8), executable: "NitroUI", now: Clock().now)
    expect(again.map(\.signature) == reports.map(\.signature), "stable signatures")
    expect(Set(reports.map(\.signature)).count == 4, "distinct signatures")
  }

  static func diagnosticsAttribution(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    clock.now -= 3_600_000
    let crashed = makeClient(directory, server: server, clock: clock, pid: 77)
    crashed.bundleSelected(updateId: updateA, sha256: digest)
    crashed.persist()
    clock.now += 1_000
    let other = makeClient(directory, server: server, clock: clock, pid: 88)
    other.bundleSelected(updateId: nil, sha256: nil)
    other.persist()
    clock.now += 3_599_000
    let reporter = makeClient(directory, server: server, clock: clock, pid: 99)
    reporter.bundleSelected(updateId: updateB, sha256: nil)
    expect(reporter.drain(), "earlier sessions uploaded")
    let before = server.events.count
    reporter.processDiagnostics(Data(metricKitPayload(pid: 77).utf8))
    reporter.processDiagnostics(Data(metricKitPayload(pid: 77).utf8))
    expect(reporter.drain(), "diagnostics uploaded")
    let crashes = server.events.dropFirst(before).filter { $0["type"] as? String == "crash" }
    expect(crashes.count == 4, "redelivered payload is processed once (\(crashes.count))")
    let native = crashes.first { ($0["crash"] as? [String: Any])?["kind"] as? String == "native_crash" } ?? [:]
    let report = native["crash"] as? [String: Any] ?? [:]
    expect(native["sessionId"] as? String == crashed.sessionId, "pid attributes the crashed session")
    expect(report["bundle"] as? [String: String] == ["source": "ota", "updateId": updateA, "sha256": digest], "crashed bundle")
    expect(report["attributed"] as? Bool == true && report["appVersion"] as? String == "1.2.3", "attributed release")
    let hang = crashes.first { ($0["crash"] as? [String: Any])?["kind"] as? String == "hang" } ?? [:]
    expect(hang["sessionId"] as? String == other.sessionId, "without a pid, the newest earlier session")
    let expectedId = ObserveDigest.eventId(at: 1_779_999_960_000, signature: ObserveDiagnostics.parse(Data(metricKitPayload(pid: 77).utf8), executable: "NitroUI", now: clock.now)[0].signature)
    expect(native["eventId"] as? String == expectedId, "deterministic event id")
    expect(ObserveFormat.isUUIDv7(expectedId), "deterministic id is a UUIDv7")

    // A second, distinct crash of the same session is not counted twice.
    let count = server.events.count
    reporter.processDiagnostics(Data(metricKitPayload(pid: 77, objc: false).utf8))
    _ = reporter.drain()
    let kinds = server.events.dropFirst(count).compactMap { ($0["crash"] as? [String: Any])?["kind"] as? String }
    expect(!kinds.contains("native_crash"), "the crashed session gets one fatal crash \(kinds)")

    let fresh = directory.deletingLastPathComponent().appendingPathComponent("diagnostics-fresh")
    let lonely = makeClient(fresh, server: server, clock: clock)
    let start = server.events.count
    lonely.processDiagnostics(Data(metricKitPayload(pid: 5).utf8))
    _ = lonely.drain()
    let unattributed = server.events.dropFirst(start).first { $0["type"] as? String == "crash" } ?? [:]
    let unattributedReport = unattributed["crash"] as? [String: Any] ?? [:]
    expect(unattributed["sessionId"] as? String == lonely.sessionId, "unknown sessions use the reporter's id")
    expect(unattributedReport["attributed"] as? Bool == false, "marked unattributed")
    expect(unattributedReport["bundle"] as? [String: String] == ["source": "unknown"], "unknown bundle")
    expect(unattributedReport["appVersion"] as? String == "1.2.3", "release from the diagnostic metadata")
  }

  /// A crash deeper than the frame cap keeps its innermost frames: the crashing code, not app startup.
  static func deepCallStack() {
    var frame = #"{"binaryName": "dyld", "binaryUUID": "D", "offsetIntoBinaryTextSegment": 1, "address": 1, "sampleCount": 1}"#
    for depth in (1..<100).reversed() {
      frame = #"{"binaryName": "Lib\#(depth)", "binaryUUID": "L", "offsetIntoBinaryTextSegment": \#(depth), "address": 1, "sampleCount": 1, "subFrames": [\#(frame)]}"#
    }
    let leaf = #"{"binaryName": "NitroUI", "binaryUUID": "B", "offsetIntoBinaryTextSegment": 777, "address": 1, "sampleCount": 1, "subFrames": [\#(frame)]}"#
    let payload = """
      {"timeStampEnd": "2026-05-28 20:26:00 +0000", "crashDiagnostics": [{"callStackTree": {"callStackPerThread": true,
        "callStacks": [{"threadAttributed": true, "callStackRootFrames": [\(leaf)]}]}, "diagnosticMetaData": {"signal": 11}}]}
      """
    let frames = ObserveDiagnostics.parse(Data(payload.utf8), executable: "NitroUI", now: Clock().now).first?.report.frames ?? []
    expect(frames.count == ObserveCrashLimits.maxFrames, "frame cap \(frames.count)")
    expect(frames.first == ObserveCrashFrame(type: "native", image: "NitroUI", offset: 777, inApp: true), "the crashing frame is kept")
    expect(frames.last?.image == "Lib63" && !frames.contains { $0.image == "dyld" }, "the outermost frames are cut \(frames.last?.image ?? "")")
  }

  /// MetricKit diagnostics the ring cannot attribute are kept, unattributed, with MetricKit's release.
  static func diagnosticsWithoutSession(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    clock.now -= 3_600_000
    let earlier = makeClient(directory, server: server, clock: clock, pid: 61)
    earlier.bundleSelected(updateId: updateA, sha256: digest)
    earlier.persist()
    clock.now += 60_000
    let older = makeClient(directory, server: server, clock: clock, pid: 62)
    older.bundleSelected(updateId: updateA, sha256: digest)
    older.persist()
    clock.now += 3_540_000
    let reporter = makeClient(directory, server: server, clock: clock, pid: 63)
    reporter.bundleSelected(updateId: updateB, sha256: nil)
    _ = reporter.drain()

    func crashes(_ payload: String) -> [[String: Any]] {
      let before = server.events.count
      reporter.processDiagnostics(Data(payload.utf8))
      _ = reporter.drain()
      return server.events.dropFirst(before).filter {
        ($0["crash"] as? [String: Any])?["kind"] as? String == "native_crash"
      }
    }
    func report(_ event: [String: Any]?) -> [String: Any] { event?["crash"] as? [String: Any] ?? [:] }

    // A pid the ring never knew is not pinned on the newest session.
    let unknownPid = crashes(metricKitPayload(pid: 9_999, end: "2026-05-28 20:20:00 +0000"))
    expect(unknownPid.count == 1 && report(unknownPid.first)["attributed"] as? Bool == false, "unknown pid is unattributed")
    expect(unknownPid.first?["sessionId"] as? String == reporter.sessionId, "under the reporting session")
    expect(report(unknownPid.first)["bundle"] as? [String: String] == ["source": "unknown"], "no guessed bundle")

    // Without a pid, an older release's crash is not blamed on the newest session of this release.
    let otherRelease = crashes(metricKitPayload(pid: nil, end: "2026-05-28 20:21:00 +0000", version: "1.2.2", build: "44"))
    expect(report(otherRelease.first)["attributed"] as? Bool == false, "other release is unattributed")
    expect(
      report(otherRelease.first)["appVersion"] as? String == "1.2.2" && report(otherRelease.first)["buildNumber"] as? String == "44",
      "keeps MetricKit's release \(report(otherRelease.first))"
    )
    expect(report(otherRelease.first)["osVersion"] as? String == "26.4", "keeps MetricKit's OS version")

    // Two crashes in one payload, with pids: each goes to its own process.
    let pids = crashes(metricKitPayload(crashes: [(61, "1.2.3", "45"), (62, "1.2.3", "45")], end: "2026-05-28 20:22:00 +0000"))
    expect(pids.map { $0["sessionId"] as? String } == [earlier.sessionId, older.sessionId], "two crashes, two sessions")

    // Two crashes in one payload, without pids: the second is kept, unattributed, not dropped.
    let fresh = directory.deletingLastPathComponent().appendingPathComponent("diagnostics-unknown-nopid")
    let first = makeClient(fresh, server: server, clock: clock, pid: 71)
    first.bundleSelected(updateId: updateA, sha256: digest)
    first.persist()
    clock.now += 1_000
    let next = makeClient(fresh, server: server, clock: clock, pid: 72)
    next.bundleSelected(updateId: nil, sha256: nil)
    let before = server.events.count
    next.processDiagnostics(Data(metricKitPayload(crashes: [(nil, "1.2.3", "45"), (nil, "1.2.3", "45")], end: "2026-05-28 20:40:00 +0000").utf8))
    _ = next.drain()
    let both = server.events.dropFirst(before).filter { report($0)["kind"] as? String == "native_crash" }
    expect(both.count == 2, "both crashes are sent (\(both.count))")
    expect(both.map { report($0)["attributed"] as? Bool } == [true, false], "the guess is used once")
    expect(both.first?["sessionId"] as? String == first.sessionId, "the newest earlier session")
  }

  /// NitroOTA's "Restart now" reloads the runtime in the same process: a new session with the new bundle.
  static func reloadStartsSession(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    clock.now -= 3_600_000
    let client = makeClient(directory, server: server, clock: clock, pid: 81)
    client.recordOtaNotice(type: "rejected", updateId: updateB, detail: "invalid-bundle")
    client.bundleSelected(updateId: updateA, sha256: digest)
    let first = client.sessionId
    client.recordJsError(name: "TypeError", message: "in A", stack: "at f (address at main.hbc:1:5)", fatal: true)
    clock.now += 5_000
    let digestB = String(repeating: "cd", count: 32)
    client.bundleSelected(updateId: updateB, sha256: digestB)
    let second = client.sessionId
    expect(second != first, "an in-process reload starts a new session")
    client.recordJsError(name: "TypeError", message: "in A", stack: "at f (address at main.hbc:1:5)", fatal: false)
    client.recordJsError(name: "RangeError", message: "in B", stack: "at g (address at main.hbc:1:9)", fatal: true)
    expect(client.drain(), "uploads")
    let sessions = server.events.filter { $0["type"] as? String == "session_started" }
    expect(sessions.map { $0["sessionId"] as? String } == [first, second], "one session_started per runtime")
    expect((sessions.last?["bundle"] as? [String: String])?["updateId"] == updateB, "the new session runs B")
    expect(server.events.filter { $0["type"] as? String == "launch_fallback" }.count == 1, "selection fallbacks belong to the first launch")
    let crashes = server.events.filter { $0["type"] as? String == "crash" }
    let summary = crashes.map { "\(($0["crash"] as? [String: Any])?["kind"] as? String ?? "")@\($0["sessionId"] as? String == first ? "A" : "B")" }
    expect(summary == ["js_fatal@A", "js_error@B", "js_fatal@B"], "each session gets its own fatal and error budget \(summary)")
    let lastBundle = (crashes.last?["crash"] as? [String: Any])?["bundle"] as? [String: String]
    expect(lastBundle == ["source": "ota", "updateId": updateB, "sha256": digestB], "crashes after the reload carry B")

    // The process later dies natively: MetricKit's pid matches both sessions; the crash ends the second.
    let reloaded = directory.deletingLastPathComponent().appendingPathComponent("reload-native")
    let host = makeClient(reloaded, server: server, clock: clock, pid: 82)
    host.bundleSelected(updateId: updateA, sha256: digest)
    clock.now += 5_000
    host.bundleSelected(updateId: updateB, sha256: digestB)
    let hostSecond = host.sessionId
    host.persist()
    clock.now += 3_500_000
    let next = makeClient(reloaded, server: server, clock: clock, pid: 83)
    next.bundleSelected(updateId: updateB, sha256: digestB)
    let before = server.events.count
    next.processDiagnostics(Data(metricKitPayload(pid: 82).utf8))
    _ = next.drain()
    let native = server.events.dropFirst(before).first { ($0["crash"] as? [String: Any])?["kind"] as? String == "native_crash" }
    expect(native?["sessionId"] as? String == hostSecond, "attributed to the reloaded session")
    expect(((native?["crash"] as? [String: Any])?["bundle"] as? [String: String])?["updateId"] == updateB, "with bundle B")
  }

  /// A fatal JavaScript error before any bundle was selected still keeps MetricKit from counting it twice.
  static func fatalBeforeSelection(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    clock.now -= 3_600_000
    let crashing = makeClient(directory, server: server, clock: clock, pid: 91)
    crashing.launchFailed(error: "TypeError: x is undefined\n    at init (address at main.hbc:1:3)")
    clock.now += 3_600_000
    let next = makeClient(directory, server: server, clock: clock, pid: 92)
    next.bundleSelected(updateId: nil, sha256: nil)
    next.processDiagnostics(Data(metricKitPayload(pid: 91).utf8))
    _ = next.drain()
    let kinds = server.events.compactMap { ($0["crash"] as? [String: Any])?["kind"] as? String }
    expect(kinds.filter { $0 == "js_fatal" }.count == 1 && !kinds.contains("native_crash"), "one crash for one process \(kinds)")
  }

  static func crashBatches(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock, pid: 95)
    client.bundleSelected(updateId: updateA, sha256: digest)
    for index in 0..<12 {
      client.recordJsError(name: "TypeError", message: "e\(index)", stack: "at f\(index) (address at main.hbc:1:\(index))", fatal: false)
    }
    client.recordJsError(name: "Error", message: "fatal", stack: "at render (address at main.hbc:1:99)", fatal: true)
    client.recordOtaNotice(type: "ready", updateId: updateA, detail: nil)
    expect(client.drain(), "uploads everything")
    let perBatch = server.bodies.map { (($0["events"] as? [[String: Any]]) ?? []).filter { $0["type"] as? String == "crash" }.count }
    expect(perBatch.count == 2 && perBatch.allSatisfy { $0 <= ObserveUploadPolicy.maxBatchCrashes }, "at most ten crashes per batch \(perBatch)")
    let kinds = server.events.compactMap { ($0["crash"] as? [String: Any])?["kind"] as? String }
    expect(kinds.count == 13 && kinds.last == "js_fatal", "the fatal crash past the tenth goes in the next batch \(kinds)")
    var queue = ObserveQueue()
    for index in 0..<15 { queue.append(entry(index % 3 == 0 ? .otaReady : .crash, at: clock.now + Int64(index)), now: clock.now) }
    let batch = queue.batch(maxEvents: 50, maxBytes: 1_000_000, overhead: 0, maxCrashes: 4)
    expect(batch.filter { $0.type == .crash }.count == 4 && batch.filter { $0.type == .otaReady }.count == 5, "queue crash cap")
  }

  static func javaScriptErrors(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock, pid: 501)
    client.bundleSelected(updateId: updateA, sha256: digest)
    for index in 0..<40 {
      client.recordJsError(name: "TypeError", message: "bad \(index)", stack: "at f\(index) (address at main.hbc:1:\(index))", fatal: false)
      client.recordJsError(name: "TypeError", message: "again", stack: "at f\(index) (address at main.hbc:1:\(index))", fatal: false)
    }
    expect(client.queueStats().events == 1 + ObserveClient.maxJsErrors, "deduplicated and capped (\(client.queueStats().events))")
    client.recordJsError(name: "Ana's", message: "for ana@example.com", stack: "at render (address at main.hbc:1:772060)", fatal: true)
    client.recordJsError(name: "TypeError", message: "second", stack: "", fatal: true)
    // No waitForWrites: a fatal error is on disk before recordJsError returns.
    let disk = ObserveQueue.load((try? Data(contentsOf: directory.appendingPathComponent("queue"))) ?? Data(), now: clock.now)
    let fatal = disk.entries.filter { $0.json.contains("\"js_fatal\"") }
    expect(fatal.count == 1, "one fatal error per session")
    let report = json(fatal.first?.json ?? "")["crash"] as? [String: Any] ?? [:]
    expect(report["exception"] as? [String: String] == ["type": "Error"], "sanitized name")
    expect(report["message"] as? String == "for [email]", "scrubbed message")
    expect(report["bundle"] as? [String: String] == ["source": "ota", "updateId": updateA, "sha256": digest], "running bundle")
    let ring = ObserveSessionRing.load((try? Data(contentsOf: directory.appendingPathComponent("sessions"))) ?? Data())
    expect(ring.record(client.sessionId)?.crashed == true, "session marked crashed on disk")

    clock.now += 60_000
    let next = makeClient(directory, server: server, clock: clock, pid: 502)
    expect(next.queueStats().events == disk.entries.count, "the next process loads the fatal error")
    next.processDiagnostics(Data(metricKitPayload(pid: 501, end: "2026-05-28 20:27:10 +0000").utf8))
    expect(next.drain(), "uploaded")
    let kinds = server.events.compactMap { ($0["crash"] as? [String: Any])?["kind"] as? String }
    expect(kinds.filter { $0 == "js_fatal" }.count == 1 && !kinds.contains("native_crash"), "the OS crash of a JS fatal session is not counted twice \(kinds)")
    expect(kinds.contains("hang"), "non-fatal diagnostics of that session stay")

    let launch = directory.deletingLastPathComponent().appendingPathComponent("javascript-launch")
    let failing = makeClient(launch, server: server, clock: clock)
    failing.bundleSelected(updateId: updateB, sha256: nil)
    failing.launchFailed(error: "Could not start NitroUI\nReferenceError: x is not defined\n    at init (address at /x/main.hbc:1:567167)")
    let launchQueue = ObserveQueue.load((try? Data(contentsOf: launch.appendingPathComponent("queue"))) ?? Data(), now: clock.now)
    expect(launchQueue.entries.map(\.type) == [.sessionStarted, .launchFailed, .crash], "launch failure with error \(launchQueue.entries.map(\.type))")
    let launchReport = json(launchQueue.entries.last?.json ?? "")["crash"] as? [String: Any] ?? [:]
    expect(launchReport["kind"] as? String == "js_fatal", "launch failure kind")
    expect(launchReport["exception"] as? [String: String] == ["type": "ReferenceError"], "launch error name")
    let launchFrames = launchReport["frames"] as? [[String: Any]] ?? []
    expect(launchFrames.first?["column"] as? Int == 567167 && launchFrames.first?["file"] as? String == "main.hbc", "launch frames")
  }

  static func crashConsent(_ directory: URL) {
    let server = FakeServer()
    let clock = Clock()
    let client = makeClient(directory, server: server, clock: clock, requireConsent: true)
    client.bundleSelected(updateId: nil, sha256: nil)
    client.recordJsError(name: "Error", message: "x", stack: "", fatal: true)
    client.processDiagnostics(Data(metricKitPayload(pid: 1).utf8))
    client.waitForWrites()
    expect(client.queueStats().events == 0 && !FileManager.default.fileExists(atPath: directory.path), "no crash data without consent")
    client.setConsent(true)
    client.processDiagnostics(Data(metricKitPayload(pid: 1).utf8))
    client.persist()
    expect(files(directory) == ["consent", "diagnostics-seen", "queue", "sessions"], "crash files \(files(directory))")
    client.setConsent(false)
    client.waitForWrites()
    expect(files(directory) == ["consent"], "withdrawal deletes the ring and processed diagnostics \(files(directory))")
    client.setConsent(true)
    client.processDiagnostics(Data(metricKitPayload(pid: 1).utf8))
    expect(client.queueStats().events > 1, "after a new grant, the payload is new again")
  }

  /// Crash events of every kind this platform produces, from a real client, for the contract check.
  fileprivate static func crashSamples(_ directory: URL, clock: Clock) -> [String] {
    let server = FakeServer()
    let client = makeClient(directory, server: server, clock: clock, pid: 7)
    client.bundleSelected(updateId: updateA, sha256: digest)
    client.recordJsError(name: "TypeError", message: "x is undefined", stack: "at f (address at main.hbc:1:42)\nat g (native)", fatal: false)
    client.recordJsError(name: "Error", message: "render failed", stack: "at App (address at main.hbc:1:7)", fatal: true)
    client.processDiagnostics(Data(metricKitPayload(pid: 9).utf8))
    client.persist()
    let queue = ObserveQueue.load((try? Data(contentsOf: directory.appendingPathComponent("queue"))) ?? Data(), now: clock.now)
    let crashes = queue.entries.filter { $0.type == .crash }.map(\.json)
    expect(crashes.count == 6, "a sample of each crash kind (\(crashes.count))")
    return crashes
  }

  /// A MetricKit payload as `MXDiagnosticPayload.jsonRepresentation()` writes it. As on a device, the
  /// attributed thread's root frame is the innermost (crashing) frame and each `subFrames` holds its
  /// caller, down to dyld's `start` (compare sentry-cocoa's captured
  /// Tests/Fixtures/MetricKitCallstacks/tree-real.json).
  static func metricKitPayload(
    pid: Int?, objc: Bool = true, end: String = "2026-05-28 20:26:00 +0000", version: String = "1.2.3", build: String = "45"
  ) -> String {
    let stack = callStackTree
    let meta = metaData(version: version, build: build)
    return """
      {"timeStampBegin": "2026-05-28 19:00:00 +0000", "timeStampEnd": "\(end)",
       "crashDiagnostics": [\(crashDiagnostic(pid: pid, objc: objc, version: version, build: build))],
       "hangDiagnostics": [{"version": "1.0.0", "callStackTree": \(stack), "diagnosticMetaData": {\(meta), "hangDuration": "3 sec"}}],
       "cpuExceptionDiagnostics": [{"version": "1.0.0", "callStackTree": \(stack), "diagnosticMetaData": {\(meta), "totalCPUTime": "90 sec", "totalSampledTime": "180 sec"}}],
       "diskWriteExceptionDiagnostics": [{"version": "1.0.0", "callStackTree": \(stack), "diagnosticMetaData": {\(meta), "writesCaused": "1,073 MB"}}]}
      """
  }

  /// A payload with only crash diagnostics, one per `(pid, version, build)`.
  static func metricKitPayload(crashes: [(Int?, String, String)], end: String = "2026-05-28 20:26:00 +0000") -> String {
    let items = crashes.enumerated().map { index, crash in
      crashDiagnostic(pid: crash.0, objc: index % 2 == 0, version: crash.1, build: crash.2)
    }
    return """
      {"timeStampBegin": "2026-05-28 19:00:00 +0000", "timeStampEnd": "\(end)", "crashDiagnostics": [\(items.joined(separator: ","))]}
      """
  }

  private static func metaData(version: String, build: String) -> String {
    #""appVersion": "\#(version)", "appBuildVersion": "\#(build)", "osVersion": "iPhone OS 26.4 (23E5)", "deviceType": "iPhone17,1", "regionFormat": "DE", "platformArchitecture": "arm64e", "bundleIdentifier": "com.example.nitroui""#
  }

  private static func crashDiagnostic(pid: Int?, objc: Bool, version: String, build: String) -> String {
    let pidField = pid.map { "\"pid\": \($0)," } ?? ""
    let reason = objc
      ? #""objectiveCexceptionReason": {"composedMessage": "unrecognized selector for ana@example.com", "className": "NSException", "exceptionName": "NSInvalidArgumentException", "arguments": [], "formatString": "x", "exceptionType": "ObjectiveC"},"#
      : ""
    return """
      {"version": "1.0.0", "callStackTree": \(callStackTree), "diagnosticMetaData": {\(pidField) \(reason) \(metaData(version: version, build: build)), "exceptionType": 1, "exceptionCode": \(objc ? 1 : 2), "signal": 11}}
      """
  }

  private static let callStackTree = #"""
    {"callStackPerThread": true, "callStacks": [
      {"threadAttributed": false, "callStackRootFrames": [{"binaryName": "libsystem_kernel.dylib", "binaryUUID": "A", "offsetIntoBinaryTextSegment": 5, "address": 1, "sampleCount": 1}]},
      {"threadAttributed": true, "callStackRootFrames": [
        {"binaryName": "libsystem_kernel.dylib", "binaryUUID": "A", "offsetIntoBinaryTextSegment": 37, "address": 2, "sampleCount": 1, "subFrames": [
        {"binaryName": "libsystem_pthread.dylib", "binaryUUID": "P", "offsetIntoBinaryTextSegment": 26, "address": 3, "sampleCount": 1, "subFrames": [
        {"binaryName": "libsystem_c.dylib", "binaryUUID": "C", "offsetIntoBinaryTextSegment": 117, "address": 4, "sampleCount": 1, "subFrames": [
        {"binaryName": "NitroUI", "binaryUUID": "B", "offsetIntoBinaryTextSegment": 1234, "address": 5, "sampleCount": 1, "subFrames": [
        {"binaryName": "UIKitCore", "binaryUUID": "U", "offsetIntoBinaryTextSegment": 99, "address": 6, "sampleCount": 1, "subFrames": [
        {"binaryName": "NitroUI", "binaryUUID": "B", "offsetIntoBinaryTextSegment": 5000, "address": 7, "sampleCount": 1, "subFrames": [
        {"binaryName": "dyld", "binaryUUID": "D", "offsetIntoBinaryTextSegment": 88416, "address": 8, "sampleCount": 1}
        ]}]}]}]}]}]}]}
    ]}
    """#
}
