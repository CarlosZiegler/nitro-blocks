import Foundation

// Parses MetricKit diagnostic payloads (`MXDiagnosticPayload.jsonRepresentation()`) into crash
// reports. Foundation only: MetricKit delivers nothing on the simulator, so the tests feed JSON.

/// One diagnostic from a payload, before it is attributed to a session.
struct ObserveDiagnostic: Equatable {
  var report: ObserveCrashReport
  /// Unix milliseconds: the end of the payload's time range, the latest the event can have happened.
  let at: Int64
  let pid: Int32?
  /// Stable across redeliveries of the same diagnostic; seeds the event id.
  let signature: String
}

enum ObserveDiagnostics {
  private static let machExceptions: [Int: String] = [
    1: "EXC_BAD_ACCESS", 2: "EXC_BAD_INSTRUCTION", 3: "EXC_ARITHMETIC", 4: "EXC_EMULATION", 5: "EXC_SOFTWARE",
    6: "EXC_BREAKPOINT", 7: "EXC_SYSCALL", 8: "EXC_MACH_SYSCALL", 9: "EXC_RPC_ALERT", 10: "EXC_CRASH",
    11: "EXC_RESOURCE", 12: "EXC_GUARD", 13: "EXC_CORPSE_NOTIFY",
  ]
  private static let signals: [Int: String] = [
    1: "SIGHUP", 2: "SIGINT", 3: "SIGQUIT", 4: "SIGILL", 5: "SIGTRAP", 6: "SIGABRT", 7: "SIGEMT", 8: "SIGFPE",
    9: "SIGKILL", 10: "SIGBUS", 11: "SIGSEGV", 12: "SIGSYS", 13: "SIGPIPE", 14: "SIGALRM", 15: "SIGTERM",
  ]
  private static let sections: [(key: String, kind: ObserveCrashKind, type: String)] = [
    ("crashDiagnostics", .nativeCrash, ""),
    ("hangDiagnostics", .hang, "Hang"),
    ("cpuExceptionDiagnostics", .cpuException, "CPUException"),
    ("diskWriteExceptionDiagnostics", .diskException, "DiskWriteException"),
  ]

  /// The payload's identity, for the set of payloads already processed.
  static func payloadSignature(_ data: Data) -> String? {
    guard let object = try? JSONSerialization.jsonObject(with: data),
      let canonical = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    else { return nil }
    return ObserveDigest.hex(ObserveDigest.sha256(String(decoding: canonical, as: UTF8.self)))
  }

  /// Crash, hang, CPU and disk-write diagnostics of a payload. `executable` marks in-app frames.
  static func parse(_ data: Data, executable: String?, now: Int64) -> [ObserveDiagnostic] {
    guard let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return [] }
    let begin = timestamp(payload["timeStampBegin"])
    let end = timestamp(payload["timeStampEnd"]) ?? begin ?? now
    let at = min(end, now)
    var result: [ObserveDiagnostic] = []
    for section in sections {
      for (index, item) in ((payload[section.key] as? [Any]) ?? []).enumerated() {
        guard let diagnostic = item as? [String: Any] else { continue }
        let meta = (diagnostic["diagnosticMetaData"] as? [String: Any]) ?? [:]
        var report = ObserveCrashReport(kind: section.kind)
        report.frames = frames(diagnostic["callStackTree"], executable: executable)
        report.appVersion = (meta["appVersion"] as? String).map { ObserveFormat.versionToken($0) }
        report.buildNumber = (meta["appBuildVersion"] as? String).map { ObserveFormat.versionToken($0) }
        report.osVersion = osVersion(meta["osVersion"] as? String)
        if section.kind == .nativeCrash {
          describeCrash(meta, into: &report)
        } else {
          report.exceptionType = section.type
        }
        let canonical = (try? JSONSerialization.data(withJSONObject: diagnostic, options: [.sortedKeys])) ?? Data()
        let signature = "\(section.key)|\(index)|\(begin ?? 0)|\(end)|"
          + ObserveDigest.hex(ObserveDigest.sha256(String(decoding: canonical, as: UTF8.self)))
        let pid = (meta["pid"] as? NSNumber).map { Int32(truncatingIfNeeded: $0.int64Value) }
        result.append(ObserveDiagnostic(report: report, at: at, pid: pid, signature: signature))
      }
    }
    return result
  }

  private static func describeCrash(_ meta: [String: Any], into report: inout ObserveCrashReport) {
    let mach = (meta["exceptionType"] as? NSNumber)?.intValue
    let code = (meta["exceptionCode"] as? NSNumber)?.int64Value
    let signal = (meta["signal"] as? NSNumber)?.intValue
    let objc = meta["objectiveCexceptionReason"] as? [String: Any]
    let objcName = (objc?["exceptionName"] as? String) ?? (objc?["className"] as? String)
    report.signal = signal.map { signals[$0] ?? "SIG\($0)" }
    report.exceptionCode = code.map { mach == 1 ? badAccessCode($0) : String(format: "0x%llx", $0) }
    if let objcName, ObserveCrashText.exceptionName(objcName) == objcName {
      report.exceptionType = objcName
    } else {
      report.exceptionType = mach.map { machExceptions[$0] ?? "EXC_\($0)" } ?? report.signal ?? "EXC_UNKNOWN"
    }
    if let composed = objc?["composedMessage"] as? String {
      let message = ObserveCrashText.scrub(composed)
      report.message = message.isEmpty ? nil : message
    }
  }

  private static func badAccessCode(_ code: Int64) -> String {
    switch code {
    case 1: "KERN_INVALID_ADDRESS"
    case 2: "KERN_PROTECTION_FAILURE"
    default: String(format: "0x%llx", code)
    }
  }

  /// The attributed thread (or the first one), innermost frame first, following the first caller.
  private static func frames(_ tree: Any?, executable: String?) -> [ObserveCrashFrame] {
    guard let stacks = (tree as? [String: Any])?["callStacks"] as? [[String: Any]], !stacks.isEmpty else { return [] }
    let stack = stacks.first { ($0["threadAttributed"] as? Bool) == true } ?? stacks[0]
    var next = (stack["callStackRootFrames"] as? [[String: Any]])?.first
    var frames: [ObserveCrashFrame] = []
    while let frame = next, frames.count < ObserveCrashLimits.maxFrames {
      if let path = frame["binaryName"] as? String,
        let image = ObserveCrashText.token(ObserveCrashText.baseName(path), max: 200)
      {
        let offset = (frame["offsetIntoBinaryTextSegment"] as? NSNumber)?.int64Value
        frames.append(
          ObserveCrashFrame(
            type: "native", image: image, offset: offset.map { max($0, 0) },
            inApp: executable.map { $0 == image }
          )
        )
      }
      next = (frame["subFrames"] as? [[String: Any]])?.first
    }
    return frames
  }

  /// `iPhone OS 26.5 (23F79)` → `26.5`.
  static func osVersion(_ value: String?) -> String? {
    guard let value,
      let range = value.range(of: "[0-9]{1,3}(\\.[0-9]{1,3})?", options: .regularExpression)
    else { return nil }
    return String(value[range])
  }

  private static let formats = ["yyyy-MM-dd HH:mm:ss Z", "yyyy-MM-dd'T'HH:mm:ssZ", "yyyy-MM-dd'T'HH:mm:ss.SSSZ"]

  /// MetricKit writes `2026-12-04 10:15:00 +0000`.
  private static func timestamp(_ value: Any?) -> Int64? {
    guard let text = value as? String else { return nil }
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = TimeZone(identifier: "UTC")
    for format in formats {
      formatter.dateFormat = format
      if let date = formatter.date(from: text) { return Int64(date.timeIntervalSince1970 * 1000) }
    }
    return nil
  }
}
