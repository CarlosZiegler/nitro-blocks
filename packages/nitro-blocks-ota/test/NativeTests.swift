import Foundation

private struct Vector: Decodable {
  struct Context: Decodable {
    let runtimeFingerprint: String
    let now: String
    let highestSequence: Int64
    let publicKeys: [String: String]
  }

  let name: String
  let envelope: OtaEnvelope
  let context: Context
  let verdict: String
}

private struct ReferenceVector: Decodable {
  let manifest: OtaScope
}

private struct FixtureKey: Decodable {
  let keyId: String
  let publicKeyBase64url: String
}

private struct LaunchFixtures: Decodable {
  struct Publication: Decodable {
    let updateId: String
    let bundle: Data
    let envelope: OtaEnvelope
  }

  let context: OtaScope
  let b: Publication
  let c: Publication
  let embedded: Publication
  let rollbackToB: Publication
}

@main
struct NativeTests {
  static func main() throws {
    let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    let fixture = URL(fileURLWithPath: "spec/test-vectors/test-key.json")
    let key = try JSONDecoder().decode(FixtureKey.self, from: Data(contentsOf: fixture))
    let keys = [key.keyId: key.publicKeyBase64url]
    let reference = try JSONDecoder().decode(
      ReferenceVector.self, from: Data(contentsOf: directory.appendingPathComponent("valid.json"))
    ).manifest
    let paths = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
    var count = 0
    for path in paths.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
      guard path.pathExtension == "json", path.lastPathComponent != "test-key.json" else { continue }
      let data = try Data(contentsOf: path)
      let vector = try JSONDecoder().decode(Vector.self, from: data)
      let scope = OtaScope(
        appId: reference.appId, platform: reference.platform, channel: reference.channel,
        runtimeFingerprint: vector.context.runtimeFingerprint, frameworkId: reference.frameworkId,
        hbcVersion: reference.hbcVersion
      )
      let actual: String
      do {
        _ = try OtaManifest.verify(
          vector.envelope, scope: scope, keys: vector.context.publicKeys,
          admission: (timestamp(vector.context.now)!, vector.context.highestSequence)
        )
        actual = "valid"
      } catch let failure as OtaFailure {
        actual = failure == .signature ? "tampered" : failure.rawValue
      }
      if actual == "expired" {
        _ = try OtaManifest.verify(vector.envelope, scope: scope, keys: vector.context.publicKeys)
      }
      require(actual == vector.verdict, "\(vector.name): expected \(vector.verdict), received \(actual)")
      print("PASS \(vector.name)")
      count += 1
    }
    require(count >= 7, "Missing shared vectors")
    try verifyLaunches(keys: keys)
  }

  private static func verifyLaunches(keys: [String: String]) throws {
    let fixtureURL = URL(fileURLWithPath: "test/launch-fixtures.json")
    let fixtures = try JSONDecoder().decode(LaunchFixtures.self, from: Data(contentsOf: fixtureURL))
    let scratch = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let root = scratch.appendingPathComponent("install")
    let replacementRoot = scratch.appendingPathComponent("replacement")
    defer { try? FileManager.default.removeItem(at: scratch) }

    func boot(
      fingerprint: String = fixtures.context.runtimeFingerprint, at storage: URL? = nil
    ) throws -> (OtaService, OtaStore) {
      let context = fixtures.context
      let config = OtaConfiguration(
        descriptor: .init(schema: 1, platform: context.platform, frameworkId: context.frameworkId, hbcVersion: context.hbcVersion),
        appId: context.appId, channel: context.channel, runtimeFingerprint: fingerprint, publicKeys: keys,
        baseURL: nil, testOnlyLoopback: nil
      )
      let store = try OtaStore(root: storage ?? root, scope: config.scope, excludeFromBackup: false)
      return (OtaService(configuration: config, store: store), store)
    }

    func stage(_ artifact: LaunchFixtures.Publication, on service: OtaService, store: OtaStore, bytes: Data? = nil) throws {
      let temp = try store.makeTemporaryBundle()
      try (bytes ?? artifact.bundle).write(to: temp)
      try service.stage(artifact.envelope, temporaryBundle: temp)
    }

    let (a, aStore) = try boot()
    let embedded = try a.selectBundle()
    require(embedded == nil, "Fresh installation uses the embedded HBC")
    try stage(fixtures.b, on: a, store: aStore)
    require(a.status().pendingUpdate?.id == fixtures.b.updateId, "A staged release exposes its verified manifest")
    let stillEmbedded = try a.selectBundle()
    require(stillEmbedded == nil, "Staging does not change the process's selection")

    let (b, store) = try boot()
    let bFile = try b.selectBundle()
    require(bFile != nil && b.status().launch == fixtures.b.updateId && store.state.pending?.attempt == 1,
      "The first B launch records a durable attempt")
    require(b.status().pendingUpdate == nil, "The running release is no longer pending")
    let wrong = try b.markReady(fixtures.c.updateId)
    let early = try b.markReady(fixtures.b.updateId)
    require(!wrong && !early && store.state.pending != nil, "Readiness needs the launch ID and native presentation")
    try b.firstScreenPresented()
    require(store.state.pending == nil && store.state.healthy.first == fixtures.b.updateId, "B becomes healthy")
    require(store.installId == aStore.installId, "Install ID is stable across launches")
    try verifyReloads(boot: boot, stage: stage, fixtures: fixtures, root: root, scratch: scratch)

    do {
      try stage(fixtures.c, on: b, store: store, bytes: Data(fixtures.c.bundle.dropLast()))
      require(false, "A truncated HBC was staged")
    } catch OtaFailure.invalidBundle {}
    var wrongVersion = fixtures.c.bundle
    wrongVersion[8] = 99
    do {
      try stage(fixtures.c, on: b, store: store, bytes: wrongVersion)
      require(false, "A different HBC version was staged")
    } catch OtaFailure.invalidBundle {}
    require(store.state.sequence == 10 && store.state.staged == nil, "Invalid HBC leaves the transaction unchanged")

    try stage(fixtures.c, on: b, store: store)
    for expected in 1...2 {
      let (cold, coldStore) = try boot()
      _ = try cold.selectBundle()
      require(cold.status().launch == fixtures.c.updateId && coldStore.state.pending?.attempt == expected,
        "An inconclusive launch consumes an attempt")
    }
    let (fallback, fallbackStore) = try boot()
    _ = try fallback.selectBundle()
    require(fallback.status().launch == fixtures.b.updateId && fallbackStore.state.quarantine.count == 1,
      "The third launch quarantines C and falls back to B")
    try fallback.firstScreenPresented()
    let confirmed = try fallback.markReady(fixtures.b.updateId)
    require(confirmed, "Native presentation can arrive before bootstrap")

    try fallback.stage(fixtures.embedded.envelope, temporaryBundle: nil)
    require(fallback.status().pendingUpdate?.rollbackTarget == "embedded", "A newly staged rollback is pending")
    let (rollback, _) = try boot()
    let rollbackFile = try rollback.selectBundle()
    require(rollbackFile == nil, "Signed embedded rollback applies on cold start")
    require(rollback.status().pendingUpdate == nil, "The selected embedded rollback is no longer pending")
    try rollback.stage(fixtures.rollbackToB.envelope, temporaryBundle: nil)
    let (restore, _) = try boot()
    let restoredFile = try restore.selectBundle()
    require(restore.status().launch == fixtures.b.updateId, "Signed rollback can restore a local update")
    try FileManager.default.copyItem(at: root, to: replacementRoot)
    try Data("corrupt".utf8).write(to: restoredFile!)
    let (corrupt, corruptStore) = try boot()
    let recoveredFile = try corrupt.selectBundle()
    require(recoveredFile == nil && corruptStore.state.quarantine.count == 2,
      "A cached HBC with a valid signature and corrupt bytes falls back to embedded")

    let (newBinary, newStore) = try boot(fingerprint: String(repeating: "d", count: 64), at: replacementRoot)
    let newFile = try newBinary.selectBundle()
    require(newFile == nil && newStore.state.sequence == 13 && newStore.installId == store.installId,
      "Binary compatibility changes without resetting the install ID or replay protection")
    print("PASS transactional staging, readiness, attempt limit, signed rollback and binary replacement")
  }

  /// B is healthy in `root`. Each case runs B, downloads C in the same process and applies it with a reload.
  private static func verifyReloads(
    boot: (String, URL?) throws -> (OtaService, OtaStore),
    stage: (LaunchFixtures.Publication, OtaService, OtaStore, Data?) throws -> Void,
    fixtures: LaunchFixtures, root: URL, scratch: URL
  ) throws {
    let fingerprint = fixtures.context.runtimeFingerprint
    let b = fixtures.b.updateId
    let c = fixtures.c.updateId
    for outcome in ["fails", "hangs", "succeeds"] {
      let storage = scratch.appendingPathComponent("reload-\(outcome)")
      try FileManager.default.copyItem(at: root, to: storage)
      let (running, store) = try boot(fingerprint, storage)
      require(!running.prepareReload(), "A reload needs this process's bundle selection")
      _ = try running.selectBundle()
      try running.firstScreenPresented()
      let bReady = try running.markReady(b)
      require(running.status().launch == b && bReady, "B runs and is confirmed")
      require(!running.prepareReload(), "Nothing is staged, so there is nothing to reload")

      try stage(fixtures.c, running, store, nil)
      running.downloading = true
      require(!running.prepareReload(), "A reload never starts while a download is writing")
      running.downloading = false
      let generation = running.generation
      require(!running.cancelReload(), "Nothing to cancel before a reload is armed")
      var attempt = ReloadAttempt()
      guard let first = attempt.arm(running) else { fatalError("C can be applied now") }
      require(running.generation == generation + 1, "The outgoing runtime stops receiving events")
      require(attempt.arm(running) == nil, "A reload is armed once")
      require(
        attempt.expire(first, service: running) && running.generation == generation && running.status().launch == b,
        "A host that never reloads is cancelled even when no screenshot was captured"
      )
      let liveFromB = try running.markReady(b)
      require(liveFromB, "After cancellation B is still ready")
      guard let retry = attempt.arm(running) else { fatalError("C can be armed again after cancellation") }
      require(!attempt.expire(first, service: running), "An old timeout cannot cancel the retry")
      require(running.generation == generation + 1, "The retry remains armed")
      try running.firstScreenPresented()
      let outgoing = try running.markReady(b)
      require(!outgoing && store.state.healthy.first == b, "The outgoing runtime cannot confirm anything")

      require(attempt.bundleSelected(), "The host selected the retry")
      let file = try running.selectBundle()
      require(!attempt.expire(retry, service: running), "A timeout cannot cancel a selected bundle")
      require(
        file != nil && running.status().launch == c && store.state.pending?.updateId == c
          && store.state.pending?.attempt == 1 && store.state.healthy.first == b,
        "The reload selects C as a pending launch, as a cold start would"
      )
      let early = try running.markReady(c)
      require(!early && store.state.pending != nil, "C stays pending until the new root is presented")

      switch outcome {
      case "fails":
        try running.launchFailed()
        require(
          store.state.quarantine.count == 1 && store.state.pending == nil && store.state.staged == nil,
          "A reloaded bundle that fails before ready is quarantined"
        )
        let (next, _) = try boot(fingerprint, storage)
        _ = try next.selectBundle()
        require(next.status().launch == b, "The next start falls back to B")
      case "hangs":
        for expected in [c, b] {
          let (next, nextStore) = try boot(fingerprint, storage)
          _ = try next.selectBundle()
          require(next.status().launch == expected, "An unconfirmed reload uses the cold-start retry budget")
          if expected == b { require(nextStore.state.quarantine.count == 1, "C is quarantined after two attempts") }
        }
      default:
        try running.firstScreenPresented()
        require(
          store.state.pending == nil && store.state.healthy == [c, b] && store.state.staged == nil,
          "C becomes healthy after the reload is presented and ready"
        )
      }
    }
    print("PASS in-process reload: armed selection, download guard, quarantine and confirmation")
  }

  static func require(_ condition: @autoclosure () -> Bool, _ message: String) {
    if !condition() {
      FileHandle.standardError.write(Data(("FAIL " + message + "\n").utf8))
      exit(1)
    }
  }
}
