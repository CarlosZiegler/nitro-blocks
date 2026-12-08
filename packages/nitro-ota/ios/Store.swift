import CryptoKit
import Darwin
import Foundation

struct OtaState: Codable {
  struct Pending: Codable {
    let updateId: String
    let attempt: Int
  }

  var sequence: Int64 = 0
  var updates: [String: OtaEnvelope] = [:]
  var staged: String?
  var healthy: [String] = []
  var pending: Pending?
  var quarantine: Set<String> = []
  var rollback: OtaEnvelope?
}

final class OtaStore {
  let installId: String
  private let directory: URL
  private let temporary: URL
  private let blobs: URL
  private let stateFile: URL
  private(set) var state: OtaState

  init(root: URL, scope: OtaScope, excludeFromBackup: Bool = true) throws {
    let manager = FileManager.default
    try manager.createDirectory(at: root, withIntermediateDirectories: true)
    if excludeFromBackup {
      var backupRoot = root
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try backupRoot.setResourceValues(values)
    }
    let installFile = root.appendingPathComponent("install-id")
    if manager.fileExists(atPath: installFile.path) {
      let value = try String(contentsOf: installFile, encoding: .utf8)
      guard UUID(uuidString: value) != nil else { throw OtaFailure.storage }
      installId = value
    } else {
      installId = UUID().uuidString.lowercased()
      try writeAtomically(Data(installId.utf8), to: installFile)
    }

    let scopeBytes = try JSONEncoder().encode([scope.appId, scope.platform, scope.channel])
    directory = root.appendingPathComponent(SHA256.hash(data: scopeBytes).hex)
    temporary = directory.appendingPathComponent("tmp")
    blobs = directory.appendingPathComponent("blobs")
    stateFile = directory.appendingPathComponent("state.json")
    try manager.createDirectory(at: blobs, withIntermediateDirectories: true)
    if manager.fileExists(atPath: temporary.path) { try manager.removeItem(at: temporary) }
    try manager.createDirectory(at: temporary, withIntermediateDirectories: true)
    if manager.fileExists(atPath: stateFile.path) {
      state = try JSONDecoder().decode(OtaState.self, from: Data(contentsOf: stateFile))
    } else {
      state = OtaState()
    }
  }

  func commit(_ updated: OtaState) throws {
    try writeAtomically(JSONEncoder().encode(updated), to: stateFile)
    state = updated
  }

  func makeTemporaryBundle() throws -> URL {
    let path = temporary.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: path, withIntermediateDirectories: false)
    return path.appendingPathComponent("main.hbc")
  }

  func blob(_ digest: String) -> URL {
    blobs.appendingPathComponent(digest + ".hbc")
  }

  func promote(_ temporaryBundle: URL, manifest: OtaManifest) throws {
    let destination = blob(manifest.digest)
    if (try? verifyBundle(destination, manifest: manifest)) != nil { return }
    try moveAtomically(temporaryBundle, to: destination)
  }
}

private extension SHA256.Digest {
  var hex: String { map { String(format: "%02x", $0) }.joined() }
}

private func writeAtomically(_ bytes: Data, to destination: URL) throws {
  let temp = destination.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".tmp")
  defer { try? FileManager.default.removeItem(at: temp) }
  guard FileManager.default.createFile(atPath: temp.path, contents: nil) else { throw OtaFailure.storage }
  let handle = try FileHandle(forWritingTo: temp)
  defer { try? handle.close() }
  try handle.write(contentsOf: bytes)
  try handle.synchronize()
  try moveAtomically(temp, to: destination)
}

private func moveAtomically(_ source: URL, to destination: URL) throws {
  guard rename(source.path, destination.path) == 0 else {
    throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
  }
  // Directory sync is best effort on filesystems that do not support it.
  let directory = open(destination.deletingLastPathComponent().path, O_RDONLY)
  if directory >= 0 {
    _ = fsync(directory)
    _ = close(directory)
  }
}
