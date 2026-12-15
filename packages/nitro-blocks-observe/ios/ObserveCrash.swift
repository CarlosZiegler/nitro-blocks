import CryptoKit
import Foundation

// Crash reports for the contract's `crash` event (packages/nitro-blocks-cloud-contract/src/crashes.ts).
// Foundation and CryptoKit only, so that test/swift.sh can compile it with plain swiftc.

enum ObserveCrashKind: String {
  case nativeCrash = "native_crash"
  case jsFatal = "js_fatal"
  case jsError = "js_error"
  case anr
  case hang
  case cpuException = "cpu_exception"
  case diskException = "disk_exception"
  case lowMemory = "low_memory"

  /// Kinds that end the process and decide crash-free sessions.
  var isFatal: Bool { self == .nativeCrash || self == .jsFatal || self == .anr }
}

enum ObserveCrashLimits {
  static let maxFrames = 64
  static let maxMessageLength = 300
  static let maxLine = 100_000_000
  static let maxColumn = 1_000_000_000
}

/// One stack frame, innermost first. Files and images are base names, never paths.
struct ObserveCrashFrame: Equatable {
  let type: String
  var function: String? = nil
  var file: String? = nil
  var line: Int? = nil
  var column: Int? = nil
  var image: String? = nil
  var offset: Int64? = nil
  var inApp: Bool? = nil

  var json: ObserveJSON {
    var fields: [(String, ObserveJSON)] = [("type", .string(type))]
    if let function { fields.append(("function", .string(function))) }
    if let file { fields.append(("file", .string(file))) }
    if let line { fields.append(("line", .number(Int64(line)))) }
    if let column { fields.append(("column", .number(Int64(column)))) }
    if let image { fields.append(("image", .string(image))) }
    if let offset { fields.append(("offset", .number(offset))) }
    if let inApp { fields.append(("inApp", .bool(inApp))) }
    return .object(fields)
  }

  /// Identity used to deduplicate repeated JavaScript errors within one session.
  var signature: String {
    "\(function ?? "")@\(file ?? image ?? ""):\(line ?? 0):\(column ?? Int(offset ?? 0))"
  }
}

struct ObserveCrashReport: Equatable {
  let kind: ObserveCrashKind
  var exceptionType: String? = nil
  var exceptionCode: String? = nil
  var signal: String? = nil
  var message: String? = nil
  var frames: [ObserveCrashFrame] = []
  var bundle: ObserveBundle = .unknown
  var appVersion: String? = nil
  var buildNumber: String? = nil
  var osVersion: String? = nil
  var attributed = true

  /// The contract's `crash` object, keys in a fixed order.
  var json: ObserveJSON {
    var fields: [(String, ObserveJSON)] = [("kind", .string(kind.rawValue))]
    if let exceptionType {
      var exception: [(String, ObserveJSON)] = [("type", .string(exceptionType))]
      if let exceptionCode { exception.append(("code", .string(exceptionCode))) }
      if let signal { exception.append(("signal", .string(signal))) }
      fields.append(("exception", .object(exception)))
    }
    if let message, !message.isEmpty { fields.append(("message", .string(message))) }
    fields.append(("frames", .array(frames.prefix(ObserveCrashLimits.maxFrames).map(\.json))))
    fields.append(("bundle", bundle.json))
    if let appVersion { fields.append(("appVersion", .string(appVersion))) }
    if let buildNumber { fields.append(("buildNumber", .string(buildNumber))) }
    if let osVersion { fields.append(("osVersion", .string(osVersion))) }
    fields.append(("attributed", .bool(attributed)))
    return .object(fields)
  }
}

enum ObserveCrashText {
  private static func regex(_ pattern: String, _ options: NSRegularExpression.Options = []) -> NSRegularExpression {
    // The patterns are constants; a failure here is a programming error caught by the tests.
    try! NSRegularExpression(pattern: pattern, options: options)
  }

  /// The contract's `scrubCrashMessage` rules, in the same order.
  private static let scrubRules: [(NSRegularExpression, String)] = [
    (regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"), "[email]"),
    (regex("(https?://[^\\s?#]+)\\?[^\\s#]*"), "$1?[query]"),
    (regex("\\b(Bearer|token|password|secret|apikey|api_key)(\\s*[:=]\\s*|\\s+)\\S+", .caseInsensitive), "$1$2[redacted]"),
    (regex("\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\b"), "[id]"),
    (regex("/(Users|home|var/mobile|data/user/[0-9]+)/[^\\s/]+"), "/$1/~"),
    (regex("[0-9]{5,}"), "[n]"),
  ]
  private static let controls = regex("[\\x{0}\\r\\n\\t]+")

  /// Removes e-mails, query strings, secrets, UUIDs, home directories and long digit runs, then caps
  /// the message at 300 UTF-16 units like the Cloud's schema.
  static func scrub(_ value: String) -> String {
    var result = replace(controls, in: value, with: " ")
    for (pattern, template) in scrubRules { result = replace(pattern, in: result, with: template) }
    result = result.trimmingCharacters(in: .whitespacesAndNewlines)
    guard result.utf16.count > ObserveCrashLimits.maxMessageLength else { return result }
    var cut = ""
    for character in result {
      if cut.utf16.count + character.utf16.count > ObserveCrashLimits.maxMessageLength - 1 { break }
      cut.append(character)
    }
    return cut + "…"
  }

  private static func replace(_ pattern: NSRegularExpression, in value: String, with template: String) -> String {
    pattern.stringByReplacingMatches(
      in: value, range: NSRange(value.startIndex..., in: value), withTemplate: template
    )
  }

  /// An error or exception class name, or `Error` when it is not an identifier.
  static func exceptionName(_ value: String?) -> String {
    guard let value, ObserveFormat.matches(value, "^[A-Za-z_$][A-Za-z0-9_$.]{0,159}$") else { return "Error" }
    return value
  }

  /// A single-line token of at most `max` characters, or nil.
  static func token(_ value: String?, max: Int) -> String? {
    guard let value else { return nil }
    let line = String(value.filter { $0 != "\0" && $0 != "\r" && $0 != "\n" }.prefix(max))
    return line.isEmpty ? nil : line
  }

  static func baseName(_ path: String) -> String {
    String(path.split(omittingEmptySubsequences: false, whereSeparator: { $0 == "/" || $0 == "\\" }).last ?? "")
  }

  private static let located = regex("^at (?:(.+?) )?\\((?:address at )?(.+):([0-9]+):([0-9]+)\\)$")
  private static let bare = regex("^at ()(.+):([0-9]+):([0-9]+)$")
  private static let native = regex("^at (.+?) \\(native\\)$")

  /// Parses a Hermes `Error.stack` like the contract's `parseHermesStack`.
  static func hermesFrames(_ stack: String) -> [ObserveCrashFrame] {
    var frames: [ObserveCrashFrame] = []
    for raw in stack.split(separator: "\n", omittingEmptySubsequences: false) {
      if frames.count >= ObserveCrashLimits.maxFrames { break }
      let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      let range = NSRange(line.startIndex..., in: line)
      if let match = located.firstMatch(in: line, range: range) ?? bare.firstMatch(in: line, range: range) {
        let group = { (index: Int) -> String in
          Range(match.range(at: index), in: line).map { String(line[$0]) } ?? ""
        }
        let function = String(group(1).prefix(200))
        let file = String(baseName(group(2)).prefix(200))
        frames.append(
          ObserveCrashFrame(
            type: "js", function: function.isEmpty ? nil : function, file: file.isEmpty ? nil : file,
            line: min(Int(group(3)) ?? 0, ObserveCrashLimits.maxLine),
            column: min(Int(group(4)) ?? 0, ObserveCrashLimits.maxColumn)
          )
        )
        continue
      }
      if let match = native.firstMatch(in: line, range: range), let name = Range(match.range(at: 1), in: line) {
        frames.append(ObserveCrashFrame(type: "js", function: String(line[name].prefix(200))))
      }
    }
    return frames
  }

  /// Splits a launch failure description into an error name and message: the first `Name: message`
  /// line before the stack, else `Error` and the first line.
  static func describe(_ description: String) -> (name: String, message: String) {
    var first: String?
    for raw in description.split(separator: "\n") {
      let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      if line.isEmpty { continue }
      if line.hasPrefix("at ") { break }
      if first == nil { first = line }
      if let colon = line.range(of: ": ") {
        let name = String(line[..<colon.lowerBound])
        if exceptionName(name) == name { return (name, String(line[colon.upperBound...])) }
      }
    }
    return ("Error", first ?? "")
  }
}

enum ObserveDigest {
  static func sha256(_ value: String) -> [UInt8] {
    Array(SHA256.hash(data: Data(value.utf8)))
  }

  static func hex(_ bytes: [UInt8]) -> String {
    bytes.map { String(format: "%02x", $0) }.joined()
  }

  /// A UUIDv7 that is the same for every delivery of one diagnostic, so the Cloud deduplicates it.
  static func eventId(at: Int64, signature: String) -> String {
    ObserveFormat.uuidV7(now: at, random: Array(sha256(signature).prefix(10)))
  }
}

/// A process that ran this app, remembered to attribute crashes reported by a later launch.
struct ObserveSessionRecord: Equatable {
  let sessionId: String
  let pid: Int32
  let startedAt: Int64
  let bundle: ObserveBundle
  let appVersion: String
  let buildNumber: String
  let osVersion: String
  var crashed: Bool

  var line: String {
    [
      sessionId, String(pid), String(startedAt), bundle.source, bundle.updateId ?? "-", bundle.sha256 ?? "-",
      appVersion, buildNumber, osVersion, crashed ? "1" : "0",
    ].joined(separator: "\t") + "\n"
  }

  init(
    sessionId: String, pid: Int32, startedAt: Int64, bundle: ObserveBundle, appVersion: String, buildNumber: String,
    osVersion: String, crashed: Bool = false
  ) {
    self.sessionId = sessionId
    self.pid = pid
    self.startedAt = startedAt
    self.bundle = bundle
    self.appVersion = appVersion
    self.buildNumber = buildNumber
    self.osVersion = osVersion
    self.crashed = crashed
  }

  init?(line: Substring) {
    let parts = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
    guard parts.count == 10, ObserveFormat.isUUIDv7(parts[0]), let pid = Int32(parts[1]),
      let startedAt = Int64(parts[2]), ["0", "1"].contains(parts[9])
    else { return nil }
    self.init(
      sessionId: parts[0], pid: pid, startedAt: startedAt,
      bundle: ObserveBundle(source: parts[3], updateId: parts[4], sha256: parts[5]),
      appVersion: ObserveFormat.versionToken(parts[6]), buildNumber: ObserveFormat.versionToken(parts[7]),
      osVersion: parts[8], crashed: parts[9] == "1"
    )
  }
}

/// The last sessions of this install, newest last.
struct ObserveSessionRing: Equatable {
  static let header = "nitro-observe-sessions 1\n"
  static let capacity = 16

  private(set) var records: [ObserveSessionRecord] = []

  mutating func add(_ record: ObserveSessionRecord) {
    records.removeAll { $0.sessionId == record.sessionId }
    records.append(record)
    if records.count > ObserveSessionRing.capacity { records.removeFirst(records.count - ObserveSessionRing.capacity) }
  }

  /// Returns false when the session is unknown or already crashed.
  @discardableResult
  mutating func markCrashed(_ sessionId: String) -> Bool {
    guard let index = records.firstIndex(where: { $0.sessionId == sessionId }), !records[index].crashed else {
      return false
    }
    records[index].crashed = true
    return true
  }

  func record(_ sessionId: String) -> ObserveSessionRecord? {
    records.first { $0.sessionId == sessionId }
  }

  /// The session an OS diagnostic belongs to, among sessions of earlier processes that started before
  /// it and ran the release the diagnostic names (MetricKit's `appVersion` and `appBuildVersion`, when
  /// present). With a pid, the newest session of that pid, else nil: the process is one the ring no
  /// longer or never knew. Without a pid (before iOS 17), the newest such session.
  func attribute(
    pid: Int32?, at time: Int64, appVersion: String?, buildNumber: String?, excluding current: Set<String>
  ) -> ObserveSessionRecord? {
    let earlier = records.filter {
      !current.contains($0.sessionId) && $0.startedAt <= time
        && (appVersion == nil || $0.appVersion == appVersion) && (buildNumber == nil || $0.buildNumber == buildNumber)
    }
    guard let pid else { return earlier.last }
    return earlier.last { $0.pid == pid }
  }

  func serialized() -> Data {
    Data((ObserveSessionRing.header + records.map(\.line).joined()).utf8)
  }

  static func load(_ data: Data) -> ObserveSessionRing {
    var ring = ObserveSessionRing()
    guard let text = String(data: data, encoding: .utf8), text.hasPrefix(header) else { return ring }
    for line in text.dropFirst(header.count).split(separator: "\n") {
      if let record = ObserveSessionRecord(line: line) { ring.add(record) }
    }
    return ring
  }
}

/// Signatures of OS diagnostic payloads already processed, newest last, capped.
struct ObserveSeenDiagnostics: Equatable {
  static let capacity = 64
  private(set) var signatures: [String] = []

  func contains(_ signature: String) -> Bool { signatures.contains(signature) }

  mutating func insert(_ signature: String) {
    guard !contains(signature) else { return }
    signatures.append(signature)
    if signatures.count > ObserveSeenDiagnostics.capacity {
      signatures.removeFirst(signatures.count - ObserveSeenDiagnostics.capacity)
    }
  }

  func serialized() -> Data { Data(signatures.map { $0 + "\n" }.joined().utf8) }

  static func load(_ data: Data) -> ObserveSeenDiagnostics {
    var seen = ObserveSeenDiagnostics()
    for line in String(decoding: data, as: UTF8.self).split(separator: "\n")
    where ObserveFormat.matches(String(line), "^[0-9a-f]{64}$") {
      seen.insert(String(line))
    }
    return seen
  }
}
