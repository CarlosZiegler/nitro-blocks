import Foundation

/// One queued event: its encoded JSON plus the fields eviction and removal need.
struct ObserveQueueEntry: Equatable {
  let eventId: String
  let type: ObserveEventType
  let at: Int64
  let json: String

  init(_ event: ObserveEvent) {
    self.init(eventId: event.eventId, type: event.type, at: event.at, json: event.json)
  }

  init(eventId: String, type: ObserveEventType, at: Int64, json: String) {
    self.eventId = eventId
    self.type = type
    self.at = at
    self.json = json
  }

  /// One line of the queue file: `<at>\t<type>\t<eventId>\t<json>\n`.
  var line: String { "\(at)\t\(type.rawValue)\t\(eventId)\t\(json)\n" }
  var bytes: Int { line.utf8.count }
}

/// The durable event queue, capped by age and size. Not thread-safe; the client serializes access.
struct ObserveQueue {
  static let header = "nitro-observe-queue 1\n"
  static let maxBytes = 1024 * 1024
  static let maxAgeMs: Int64 = 7 * 24 * 60 * 60 * 1000

  private(set) var entries: [ObserveQueueEntry] = []
  private(set) var bytes = 0
  let byteLimit: Int

  init(byteLimit: Int = ObserveQueue.maxBytes) {
    self.byteLimit = byteLimit
  }

  var isEmpty: Bool { entries.isEmpty }

  mutating func append(_ entry: ObserveQueueEntry, now: Int64) {
    guard !entries.contains(where: { $0.eventId == entry.eventId }) else { return }
    entries.append(entry)
    bytes += entry.bytes
    prune(now: now)
  }

  /// Drops events older than seven days, then evicts the oldest event of the lowest priority
  /// until the queue fits its byte cap.
  mutating func prune(now: Int64) {
    let cutoff = now - ObserveQueue.maxAgeMs
    if entries.contains(where: { $0.at < cutoff }) {
      entries.removeAll { $0.at < cutoff }
      bytes = entries.reduce(0) { $0 + $1.bytes }
    }
    while bytes > byteLimit, let victim = evictionIndex() {
      bytes -= entries.remove(at: victim).bytes
    }
  }

  private func evictionIndex() -> Int? {
    guard let lowest = entries.map(\.type.priority).min() else { return nil }
    var candidate: Int?
    for (index, entry) in entries.enumerated() where entry.type.priority == lowest {
      if let current = candidate, entries[current].at <= entry.at { continue }
      candidate = index
    }
    return candidate
  }

  mutating func remove(_ ids: Set<String>) {
    guard !ids.isEmpty else { return }
    entries.removeAll { ids.contains($0.eventId) }
    bytes = entries.reduce(0) { $0 + $1.bytes }
  }

  mutating func removeAll() {
    entries = []
    bytes = 0
  }

  /// The oldest events, in queue order, that fit `maxEvents` and `maxBytes` of envelope JSON, with at
  /// most `maxCrashes` crash events: the Cloud rejects the crashes past its per-batch limit while still
  /// accepting the batch, so the later crashes wait for the next batch instead. `overhead` is the size
  /// of the envelope with an empty event array.
  func batch(
    maxEvents: Int, maxBytes: Int, overhead: Int, maxCrashes: Int = ObserveUploadPolicy.maxBatchCrashes
  ) -> [ObserveQueueEntry] {
    var result: [ObserveQueueEntry] = []
    var total = overhead
    var crashes = 0
    for entry in entries {
      guard result.count < maxEvents else { break }
      if entry.type == .crash, crashes >= maxCrashes { continue }
      let size = entry.json.utf8.count + (result.isEmpty ? 0 : 1)
      if total + size > maxBytes {
        // An event that can never fit is left to age out rather than block the queue.
        if result.isEmpty { continue }
        break
      }
      result.append(entry)
      total += size
      if entry.type == .crash { crashes += 1 }
    }
    return result
  }

  func serialized() -> Data {
    var text = ObserveQueue.header
    for entry in entries { text += entry.line }
    return Data(text.utf8)
  }

  /// Reads a queue file. Malformed lines and a foreign header are ignored.
  static func load(_ data: Data, now: Int64, byteLimit: Int = ObserveQueue.maxBytes) -> ObserveQueue {
    var queue = ObserveQueue(byteLimit: byteLimit)
    guard let text = String(data: data, encoding: .utf8), text.hasPrefix(header) else { return queue }
    var seen: Set<String> = []
    for line in text.dropFirst(header.count).split(separator: "\n", omittingEmptySubsequences: true) {
      let parts = line.split(separator: "\t", maxSplits: 3, omittingEmptySubsequences: false)
      guard parts.count == 4, let at = Int64(parts[0]), let type = ObserveEventType(rawValue: String(parts[1])),
        ObserveFormat.isUUIDv7(String(parts[2])), parts[3].hasPrefix("{"), parts[3].hasSuffix("}")
      else { continue }
      let entry = ObserveQueueEntry(eventId: String(parts[2]), type: type, at: at, json: String(parts[3]))
      guard seen.insert(entry.eventId).inserted else { continue }
      queue.entries.append(entry)
      queue.bytes += entry.bytes
    }
    queue.prune(now: now)
    return queue
  }
}
