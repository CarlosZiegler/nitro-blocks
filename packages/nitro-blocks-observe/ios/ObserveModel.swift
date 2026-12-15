import Foundation

// Event model, wire encoding and validation for the Nitro Cloud event contract
// (packages/nitro-blocks-cloud-contract/src/events.ts). This file must not import UIKit or NitroModules
// so that test/swift.sh can compile it with plain swiftc.

enum ObserveEventType: String, CaseIterable {
  case sessionStarted = "session_started"
  case otaOffered = "ota_offered"
  case otaStaged = "ota_staged"
  case otaExecuted = "ota_executed"
  case otaReady = "ota_ready"
  case otaRejected = "ota_rejected"
  case otaRolledBack = "ota_rolled_back"
  case launchFallback = "launch_fallback"
  case launchFailed = "launch_failed"
  case crash = "crash"

  /// Higher values survive longer when the queue is over its byte cap.
  var priority: Int {
    switch self {
    case .crash, .launchFailed, .otaRolledBack, .launchFallback, .otaRejected: 3
    case .otaExecuted, .otaReady, .sessionStarted: 2
    case .otaOffered, .otaStaged: 1
    }
  }
}

enum ObserveDetail {
  /// The contract's `eventDetail` enum. Anything else is sent as `other`.
  static let values: Set<String> = [
    "malformed", "replay", "expired", "http", "storage", "tampered-manifest", "wrong-key",
    "wrong-fingerprint", "unsupported-schema", "invalid-bundle", "unavailable-rollback-target",
    "quarantined", "attempt-limit", "launch-failed", "network", "other",
  ]

  /// Maps a nitro-ota notice detail to the enum. Free text never leaves the device.
  static func map(_ raw: String?) -> String? {
    guard let raw else { return nil }
    var value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if value.hasPrefix("NitroOTA: ") { value = String(value.dropFirst("NitroOTA: ".count)) }
    return values.contains(value) ? value : "other"
  }
}

struct ObserveBundle: Equatable {
  let source: String
  let updateId: String?
  let sha256: String?

  init(updateId: String?, sha256: String?) {
    let id = ObserveFormat.updateId(updateId)
    source = updateId == nil ? "embedded" : "ota"
    self.updateId = id
    self.sha256 = ObserveFormat.sha256(sha256)
  }

  /// A bundle restored from the session ring, or `unknown` when the crashed code cannot be told.
  init(source: String, updateId: String?, sha256: String?) {
    self.source = ["embedded", "ota"].contains(source) ? source : "unknown"
    self.updateId = ObserveFormat.updateId(updateId)
    self.sha256 = ObserveFormat.sha256(sha256)
  }

  static let unknown = ObserveBundle(source: "unknown", updateId: nil, sha256: nil)

  var json: ObserveJSON {
    var fields: [(String, ObserveJSON)] = [("source", .string(source))]
    if let updateId { fields.append(("updateId", .string(updateId))) }
    if let sha256 { fields.append(("sha256", .string(sha256))) }
    return .object(fields)
  }
}

struct ObserveEvent {
  let eventId: String
  let sessionId: String
  let type: ObserveEventType
  /// Unix time in milliseconds.
  let at: Int64
  var updateId: String? = nil
  var attempt: Int? = nil
  var detail: String? = nil
  var bundle: ObserveBundle? = nil
  var crash: ObserveCrashReport? = nil

  /// Compact JSON with the contract's keys in a fixed order.
  var json: String {
    var fields: [(String, ObserveJSON)] = [
      ("eventId", .string(eventId)),
      ("sessionId", .string(sessionId)),
      ("type", .string(type.rawValue)),
      ("at", .string(ObserveFormat.timestamp(at))),
    ]
    if let updateId { fields.append(("updateId", .string(updateId))) }
    if let attempt { fields.append(("attempt", .number(Int64(attempt)))) }
    if let detail { fields.append(("detail", .string(detail))) }
    if let bundle { fields.append(("bundle", bundle.json)) }
    if let crash { fields.append(("crash", crash.json)) }
    return ObserveJSON.object(fields).encoded
  }
}

/// The parts of a nitro-ota notice that become an event.
struct ObserveNoticeEvent: Equatable {
  let type: ObserveEventType
  var updateId: String? = nil
  var attempt: Int? = nil
  var detail: String? = nil
}

enum ObserveMapping {
  /// Maps a native nitro-ota notice (type, update id, detail) to an event, or nil to ignore it.
  static func notice(type: String, updateId: String?, detail: String?) -> ObserveNoticeEvent? {
    let id = ObserveFormat.updateId(updateId)
    switch type {
    case "checked":
      guard let id else { return nil }
      return ObserveNoticeEvent(type: .otaOffered, updateId: id)
    case "staged":
      return ObserveNoticeEvent(type: .otaStaged, updateId: id)
    case "launchStarted":
      let attempt = detail.flatMap { Int($0.trimmingCharacters(in: .whitespaces)) }.map { min(max($0, 1), 100) }
      return ObserveNoticeEvent(type: .otaExecuted, updateId: id, attempt: attempt)
    case "ready":
      return ObserveNoticeEvent(type: .otaReady, updateId: id)
    case "rejected":
      return ObserveNoticeEvent(type: .otaRejected, updateId: id, detail: ObserveDetail.map(detail))
    case "rolledBack":
      return ObserveNoticeEvent(type: .otaRolledBack, updateId: id, detail: ObserveDetail.map(detail))
    default:
      return nil
    }
  }
}

indirect enum ObserveJSON {
  case string(String)
  case number(Int64)
  case bool(Bool)
  case array([ObserveJSON])
  case object([(String, ObserveJSON)])
  /// Pre-encoded JSON values, emitted as an array.
  case rawArray([String])

  var encoded: String {
    switch self {
    case .string(let value): return ObserveJSON.quote(value)
    case .number(let value): return String(value)
    case .bool(let value): return value ? "true" : "false"
    case .array(let values): return "[" + values.map(\.encoded).joined(separator: ",") + "]"
    case .object(let fields):
      return "{" + fields.map { ObserveJSON.quote($0.0) + ":" + $0.1.encoded }.joined(separator: ",") + "}"
    case .rawArray(let values): return "[" + values.joined(separator: ",") + "]"
    }
  }

  static func quote(_ value: String) -> String {
    var result = "\""
    for scalar in value.unicodeScalars {
      switch scalar {
      case "\"": result += "\\\""
      case "\\": result += "\\\\"
      case "\n": result += "\\n"
      case "\r": result += "\\r"
      case "\t": result += "\\t"
      default:
        if scalar.value < 0x20 || scalar.value == 0x2028 || scalar.value == 0x2029 {
          result += String(format: "\\u%04x", scalar.value)
        } else {
          result.unicodeScalars.append(scalar)
        }
      }
    }
    return result + "\""
  }
}

enum ObserveFormat {
  static func matches(_ value: String, _ pattern: String) -> Bool {
    value.range(of: pattern, options: .regularExpression) != nil
  }

  static func isUUIDv7(_ value: String) -> Bool {
    matches(value, "^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
  }

  static func isUUID(_ value: String) -> Bool {
    matches(value, "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
  }

  static func updateId(_ value: String?) -> String? {
    guard let value = value?.lowercased(), isUUIDv7(value) else { return nil }
    return value
  }

  static func sha256(_ value: String?) -> String? {
    guard let value = value?.lowercased(), matches(value, "^[0-9a-f]{64}$") else { return nil }
    return value
  }

  static func channel(_ value: String?) -> String? {
    guard let value, matches(value, "^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$") else { return nil }
    return value
  }

  static func appId(_ value: String?) -> String? {
    guard let value, matches(value, "^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$") else { return nil }
    return value
  }

  /// Version and build strings keep only the contract's characters, at most 40 of them.
  static func versionToken(_ value: String?) -> String {
    let allowed = Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.+-")
    let token = String((value ?? "").filter { allowed.contains($0) }.prefix(40))
    return token.isEmpty ? "0" : token
  }

  /// Keeps the contract's model characters, at most 64 of them, starting with a letter or digit.
  static func deviceModel(_ value: String?) -> String? {
    let allowed = Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ,._()+-")
    let kept = (value ?? "").filter { allowed.contains($0) }.drop { !$0.isLetter && !$0.isNumber }
    let model = String(kept.prefix(64)).trimmingCharacters(in: .whitespaces)
    return model.isEmpty ? nil : model
  }

  static func osVersion(major: Int, minor: Int) -> String {
    "\(min(max(major, 0), 999)).\(min(max(minor, 0), 999))"
  }

  /// RFC 3339 UTC timestamp with milliseconds, for example `2026-12-03T10:15:30.123Z`.
  static func timestamp(_ milliseconds: Int64) -> String {
    let ms = milliseconds >= 0 ? milliseconds : 0
    let seconds = ms / 1000
    let days = seconds / 86_400
    let secondOfDay = seconds % 86_400
    // Howard Hinnant's civil_from_days.
    let z = days + 719_468
    let era = z / 146_097
    let doe = z - era * 146_097
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    let mp = (5 * doy + 2) / 153
    let day = doy - (153 * mp + 2) / 5 + 1
    let month = mp < 10 ? mp + 3 : mp - 9
    let year = yoe + era * 400 + (month <= 2 ? 1 : 0)
    return String(
      format: "%04lld-%02lld-%02lldT%02lld:%02lld:%02lld.%03lldZ", year, month, day,
      secondOfDay / 3600, secondOfDay % 3600 / 60, secondOfDay % 60, ms % 1000
    )
  }

  /// UUIDv7 (RFC 9562), lowercase, from a millisecond timestamp and ten random bytes.
  static func uuidV7(now: Int64, random: [UInt8]) -> String {
    precondition(random.count >= 10)
    var bytes = [UInt8](repeating: 0, count: 16)
    var time = UInt64(max(now, 0))
    for index in stride(from: 5, through: 0, by: -1) {
      bytes[index] = UInt8(time & 0xff)
      time >>= 8
    }
    bytes[6] = (random[0] & 0x0f) | 0x70
    bytes[7] = random[1]
    bytes[8] = (random[2] & 0x3f) | 0x80
    bytes[9] = random[3]
    for index in 0..<6 { bytes[10 + index] = random[4 + index] }
    let hex = bytes.map { String(format: "%02x", $0) }.joined()
    let parts = [0..<8, 8..<12, 12..<16, 16..<20, 20..<32].map { range in
      String(hex[hex.index(hex.startIndex, offsetBy: range.lowerBound)..<hex.index(hex.startIndex, offsetBy: range.upperBound)])
    }
    return parts.joined(separator: "-")
  }

  static func randomBytes(_ count: Int) -> [UInt8] {
    var generator = SystemRandomNumberGenerator()
    return (0..<count).map { _ in UInt8.random(in: 0...255, using: &generator) }
  }
}

/// The validated `nitro-observe.json` resource.
struct ObserveConfiguration: Equatable {
  let ingestURL: URL
  let ingestKey: String
  let requireConsent: Bool

  /// Returns nil for a missing field, a bad key or an endpoint the module may not call.
  /// `loopbackHost` is the only plain-HTTP host allowed, and only with `testOnlyLoopback`.
  static func parse(_ data: Data, loopbackHost: String?) -> ObserveConfiguration? {
    guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let endpoint = object["endpoint"] as? String,
      let ingestKey = object["ingestKey"] as? String
    else { return nil }
    let requireConsent = object["requireConsent"]
    guard requireConsent == nil || requireConsent is Bool else { return nil }
    let testOnlyLoopback = (object["testOnlyLoopback"] as? Bool) == true
    return make(
      endpoint: endpoint, ingestKey: ingestKey, requireConsent: (requireConsent as? Bool) ?? false,
      testOnlyLoopback: testOnlyLoopback, loopbackHost: loopbackHost
    )
  }

  static func make(
    endpoint: String, ingestKey: String, requireConsent: Bool, testOnlyLoopback: Bool, loopbackHost: String?
  ) -> ObserveConfiguration? {
    guard ObserveFormat.matches(ingestKey, "^nik_[0-9a-z]{10,40}$"),
      var components = URLComponents(string: endpoint),
      let host = components.host, !host.isEmpty,
      components.user == nil, components.password == nil,
      components.query == nil, components.fragment == nil
    else { return nil }
    let scheme = components.scheme?.lowercased()
    let allowed =
      scheme == "https"
      || (scheme == "http" && testOnlyLoopback && loopbackHost != nil && host == loopbackHost)
    guard allowed else { return nil }
    let base = components.percentEncodedPath.replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
    components.percentEncodedPath = base + "/v1/ingest/events"
    guard let url = components.url else { return nil }
    return ObserveConfiguration(ingestURL: url, ingestKey: ingestKey, requireConsent: requireConsent)
  }
}

/// App and device context sent with every batch. No personal data.
struct ObserveAppInfo: Equatable {
  let appId: String
  let platform: String
  let version: String
  let buildNumber: String
  let runtimeFingerprint: String?
  let channel: String?
  let osVersion: String
  /// Hardware model identifier such as `iPhone16,2`. Never the name a person gave the device.
  let model: String?

  static func make(
    appId: String?, platform: String, version: String?, buildNumber: String?,
    runtimeFingerprint: String?, channel: String?, osVersion: String, model: String? = nil
  ) -> ObserveAppInfo? {
    guard let appId = ObserveFormat.appId(appId), platform == "ios" || platform == "android" else { return nil }
    return ObserveAppInfo(
      appId: appId, platform: platform, version: ObserveFormat.versionToken(version),
      buildNumber: ObserveFormat.versionToken(buildNumber),
      runtimeFingerprint: ObserveFormat.sha256(runtimeFingerprint), channel: ObserveFormat.channel(channel),
      osVersion: osVersion, model: ObserveFormat.deviceModel(model)
    )
  }
}

enum ObserveEnvelope {
  static let sdkName = "nitro-observe"
  static let sdkVersion = "0.2.0"
  static let schema: Int64 = 2

  /// The contract's `ingestEnvelope`, with already-encoded events.
  static func json(app: ObserveAppInfo, installId: String, sentAt: Int64, events: [String]) -> String {
    var appFields: [(String, ObserveJSON)] = [
      ("appId", .string(app.appId)),
      ("platform", .string(app.platform)),
      ("version", .string(app.version)),
      ("buildNumber", .string(app.buildNumber)),
    ]
    if let fingerprint = app.runtimeFingerprint { appFields.append(("runtimeFingerprint", .string(fingerprint))) }
    if let channel = app.channel { appFields.append(("channel", .string(channel))) }
    var deviceFields: [(String, ObserveJSON)] = [("osVersion", .string(app.osVersion))]
    if let model = app.model { deviceFields.append(("model", .string(model))) }
    return ObserveJSON.object([
      ("schema", .number(schema)),
      ("sdk", .object([("name", .string(sdkName)), ("version", .string(sdkVersion))])),
      ("app", .object(appFields)),
      ("device", .object(deviceFields)),
      ("installId", .string(installId)),
      ("sentAt", .string(ObserveFormat.timestamp(sentAt))),
      ("events", .rawArray(events)),
    ]).encoded
  }
}
