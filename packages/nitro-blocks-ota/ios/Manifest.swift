import CryptoKit
import Foundation

enum OtaFailure: String, LocalizedError {
  case malformed, replay, expired, http, storage
  case signature = "tampered-manifest"
  case unknownKey = "wrong-key"
  case incompatible = "wrong-fingerprint"
  case schema = "unsupported-schema"
  case invalidBundle = "invalid-bundle"
  case rollbackTarget = "unavailable-rollback-target"
  case quarantined

  var errorDescription: String? { "NitroOTA: \(rawValue)" }
}

struct OtaScope: Decodable {
  let appId: String
  let platform: String
  let channel: String
  let runtimeFingerprint: String
  let frameworkId: String
  let hbcVersion: UInt32
}

struct OtaConfiguration: Decodable {
  struct Descriptor: Decodable {
    let schema: Int
    let platform: String
    let frameworkId: String
    let hbcVersion: UInt32
  }

  let descriptor: Descriptor
  let appId: String
  let channel: String
  let runtimeFingerprint: String
  let publicKeys: [String: String]
  let baseURL: URL?
  let testOnlyLoopback: Bool?

  var scope: OtaScope {
    OtaScope(
      appId: appId, platform: descriptor.platform, channel: channel,
      runtimeFingerprint: runtimeFingerprint, frameworkId: descriptor.frameworkId,
      hbcVersion: descriptor.hbcVersion
    )
  }
}

struct OtaEnvelope: Codable {
  let manifest: String
  let keyId: String
  let alg: String
  let sig: String
}

struct OtaManifest: Decodable {
  struct Asset: Decodable {
    let key: String
    let sha256: String
    let size: Int
    let contentType: String
    let url: String
  }
  struct Rollback: Decodable {
    let to: String
  }

  let schema: Int
  let appId: String
  let platform: String
  let channel: String
  let runtimeFingerprint: String
  let frameworkId: String
  let hbcVersion: UInt32
  let updateId: String
  let sequence: Int64
  let createdAt: String
  let expiresAt: String
  let launchAsset: Asset
  let rollback: Rollback?
  private(set) var metadataJson: String?

  var id: String { updateId.lowercased() }
  var digest: String { launchAsset.sha256.lowercased() }
  var rollbackTarget: String? { rollback?.to.lowercased() }

  static let envelopeLimit = 256 * 1024
  static let bundleLimit = 32 * 1024 * 1024
  static let maxSequence: Int64 = 9_007_199_254_740_991

  static func verify(
    _ envelope: OtaEnvelope, scope: OtaScope, keys: [String: String],
    admission: (now: Date, lastSequence: Int64)? = nil
  ) throws -> OtaManifest {
    guard envelope.alg == "ed25519",
      let bytes = decodeBase64URL(envelope.manifest),
      let signature = decodeBase64URL(envelope.sig), signature.count == 64
    else { throw OtaFailure.malformed }
    guard let encodedKey = keys[envelope.keyId], let rawKey = decodeBase64URL(encodedKey),
      let key = try? Curve25519.Signing.PublicKey(rawRepresentation: rawKey)
    else { throw OtaFailure.unknownKey }
    guard key.isValidSignature(signature, for: bytes) else { throw OtaFailure.signature }

    guard String(data: bytes, encoding: .utf8) != nil,
      let object = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any]
    else { throw OtaFailure.malformed }
    guard let schema = try? JSONDecoder().decode(Schema.self, from: bytes)
    else { throw OtaFailure.malformed }
    guard schema.schema == 1 else { throw OtaFailure.schema }
    guard var manifest = try? JSONDecoder().decode(Self.self, from: bytes),
      let assets = object["assets"] as? [Any], assets.isEmpty,
      let metadata = object["metadata"] as? [String: Any], !(object["rollback"] is NSNull),
      isUUIDv7(manifest.updateId), (1...maxSequence).contains(manifest.sequence),
      timestamp(manifest.createdAt) != nil, let expires = timestamp(manifest.expiresAt),
      manifest.launchAsset.key == "main",
      isHexDigest(manifest.launchAsset.sha256), (0...bundleLimit).contains(manifest.launchAsset.size),
      manifest.launchAsset.contentType == "application/vnd.hermes.hbc",
      validAssetReference(manifest.launchAsset.url)
    else { throw OtaFailure.malformed }

    if let rollback = manifest.rollback {
      guard rollback.to == "embedded" || isUUIDv7(rollback.to) else { throw OtaFailure.malformed }
    } else if manifest.launchAsset.size < 12 {
      throw OtaFailure.malformed
    }
    guard manifest.appId == scope.appId, manifest.platform == scope.platform,
      manifest.channel == scope.channel, manifest.runtimeFingerprint == scope.runtimeFingerprint,
      manifest.frameworkId == scope.frameworkId, manifest.hbcVersion == scope.hbcVersion
    else { throw OtaFailure.incompatible }
    if let admission {
      guard expires > admission.now else { throw OtaFailure.expired }
      guard manifest.sequence > admission.lastSequence else { throw OtaFailure.replay }
    }
    if let data = try? JSONSerialization.data(withJSONObject: metadata), data.count <= 16 * 1024 {
      manifest.metadataJson = String(decoding: data, as: UTF8.self)
    }
    return manifest
  }

  private enum CodingKeys: String, CodingKey {
    case schema, appId, platform, channel, runtimeFingerprint, frameworkId, hbcVersion
    case updateId, sequence, createdAt, expiresAt, launchAsset, rollback
  }

  private struct Schema: Decodable { let schema: Int }

  private static func validAssetReference(_ value: String) -> Bool {
    guard !value.isEmpty, value.rangeOfCharacter(from: .whitespacesAndNewlines.union(.controlCharacters)) == nil,
      !value.contains("\\"),
      value.range(of: #"%(?![0-9a-fA-F]{2})"#, options: .regularExpression) == nil,
      let reference = URLComponents(string: value)
    else { return false }
    if let scheme = reference.scheme {
      return scheme.lowercased() == "https" && reference.host?.isEmpty == false
        && reference.user == nil && reference.password == nil
    }
    return reference.user == nil && reference.password == nil
  }
}

func isHexDigest(_ value: String) -> Bool {
  value.range(of: #"\A[0-9a-fA-F]{64}\z"#, options: .regularExpression) != nil
}

private func isUUIDv7(_ value: String) -> Bool {
  value.range(of: #"\A[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z"#,
    options: [.regularExpression, .caseInsensitive]) != nil
}

func decodeBase64URL(_ value: String) -> Data? {
  let standard = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
  let padding = (4 - standard.utf8.count % 4) % 4
  let decoded = Data(base64Encoded: standard + String(repeating: "=", count: padding))
  guard let decoded,
    decoded.base64EncodedString().replacingOccurrences(of: "=", with: "")
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_") == value
  else { return nil }
  return decoded
}

func timestamp(_ value: String) -> Date? {
  guard value.range(of: #"\A[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-5][0-9](\.[0-9]{1,9})?([Zz]|\+00:00)\z"#,
    options: .regularExpression) != nil
  else { return nil }
  let formatter = ISO8601DateFormatter()
  let normalized = value.prefix(19).uppercased() + "Z"
  guard let wholeSeconds = formatter.date(from: normalized),
    formatter.string(from: wholeSeconds) == normalized
  else { return nil }
  let fraction = value.dropFirst(19).prefix { $0 == "." || $0.isASCII && $0.isNumber }
  return wholeSeconds.addingTimeInterval(Double("0" + fraction) ?? 0)
}

func verifyBundle(_ file: URL, manifest: OtaManifest) throws {
  let handle = try FileHandle(forReadingFrom: file)
  defer { try? handle.close() }
  let header = try handle.read(upToCount: 12) ?? Data()
  let expectedMagic: [UInt8] = [0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f]
  let version = (0..<4).map { UInt8(truncatingIfNeeded: manifest.hbcVersion >> ($0 * 8)) }
  guard header.elementsEqual(expectedMagic + version) else { throw OtaFailure.invalidBundle }

  var hash = SHA256()
  hash.update(data: header)
  var size = header.count
  while let chunk = try handle.read(upToCount: 64 * 1024), !chunk.isEmpty {
    size += chunk.count
    guard size <= manifest.launchAsset.size else { throw OtaFailure.invalidBundle }
    hash.update(data: chunk)
  }
  let digest = hash.finalize().map { String(format: "%02x", $0) }.joined()
  guard size == manifest.launchAsset.size, digest == manifest.digest else { throw OtaFailure.invalidBundle }
}
