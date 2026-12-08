internal import Foundation

// Platform-free pieces of playback analysis: the spectrum analyzer, the playback state machine, the
// queue that holds analysis frames until the speaker reaches them, the timeline that times them
// against the player, and the channel bookkeeping.
// `test/ios/EffectAudioModelMain.swift` compiles this file alone; `EffectAudioModel.kt` mirrors it.

/// One analyzed frame of playback audio: overall level plus four perceptual frequency bands.
struct AudioAnalysisSample: Equatable {
  var level: Double = 0
  var low: Double = 0
  var lowMid: Double = 0
  var highMid: Double = 0
  var high: Double = 0

  static let silent = AudioAnalysisSample()
}

/// 1024-point Hann-windowed radix-2 FFT analyzer with 50% overlap (a frame every 512 samples).
/// Buffers are allocated once, so feeding it performs no heap allocation.
final class AudioSpectrumAnalyzer {
  static let fftSize = 1024
  private let n = AudioSpectrumAnalyzer.fftSize
  private let halfN = AudioSpectrumAnalyzer.fftSize / 2
  private var window: [Float]
  private var re: [Float]
  private var im: [Float]
  private var ring: [Float]
  private var ringFill = 0

  init() {
    let size = AudioSpectrumAnalyzer.fftSize
    window = (0..<size).map { i in 0.5 * (1.0 - cosf(2.0 * .pi * Float(i) / Float(size - 1))) }
    re = [Float](repeating: 0, count: size)
    im = [Float](repeating: 0, count: size)
    ring = [Float](repeating: 0, count: size)
  }

  func reset() {
    ringFill = 0
    for i in 0..<n { ring[i] = 0 }
  }

  /// Feeds mono samples in [-1, 1] whose first sample sits at `startFrame` on the playback
  /// timeline. `emit` receives every completed frame with the timeline frame at its window center.
  func push(
    mono: UnsafePointer<Float>,
    count: Int,
    sampleRate: Double,
    startFrame: Int64,
    emit: (Int64, AudioAnalysisSample) -> Void
  ) {
    guard count > 0, sampleRate > 0 else { return }
    var offset = 0
    while offset < count {
      let take = min(count - offset, n - ringFill)
      for i in 0..<take { ring[ringFill + i] = mono[offset + i] }
      ringFill += take
      offset += take
      if ringFill >= n {
        // The window ends at `startFrame + offset`; its center is half a window earlier.
        emit(startFrame + Int64(offset) - Int64(halfN), analyzeRing(sampleRate: sampleRate))
        for i in 0..<halfN { ring[i] = ring[i + halfN] }
        ringFill = halfN
      }
    }
  }

  private func analyzeRing(sampleRate: Double) -> AudioAnalysisSample {
    var sumSquares: Float = 0
    for i in 0..<n {
      let sample = ring[i]
      sumSquares += sample * sample
      re[i] = sample * window[i]
      im[i] = 0
    }
    let rms = sqrtf(sumSquares / Float(n))
    fftInPlace()
    // Normalize magnitudes for the Hann window's coherent gain (~0.5) and the two-sided FFT.
    let norm = Float(n) * 0.25
    let binHz = Float(sampleRate) / Float(n)
    return AudioAnalysisSample(
      level: pow(normalizeDb(rms, floorDb: -46, ceilingDb: -8), 0.85),
      low: normalizeDb(bandRms(60, 260, binHz, norm), floorDb: -50, ceilingDb: -14),
      lowMid: normalizeDb(bandRms(260, 900, binHz, norm), floorDb: -48, ceilingDb: -12),
      highMid: normalizeDb(bandRms(900, 2800, binHz, norm), floorDb: -54, ceilingDb: -18),
      high: normalizeDb(bandRms(2800, 9000, binHz, norm), floorDb: -60, ceilingDb: -24)
    )
  }

  private func bandRms(_ fromHz: Float, _ toHz: Float, _ binHz: Float, _ norm: Float) -> Float {
    let start = max(1, Int(floorf(fromHz / binHz)))
    let end = min(halfN - 1, Int(ceilf(toHz / binHz)))
    guard start <= end else { return 0 }
    var energy: Float = 0
    for k in start...end {
      let r = re[k] / norm
      let m = im[k] / norm
      energy += r * r + m * m
    }
    return sqrtf(energy / Float(end - start + 1))
  }

  private func normalizeDb(_ magnitude: Float, floorDb: Double, ceilingDb: Double) -> Double {
    let db = 20.0 * log10(Double(max(magnitude, 1e-6)))
    return min(max((db - floorDb) / max(ceilingDb - floorDb, 1.0), 0.0), 1.0)
  }

  /// Iterative radix-2 Cooley-Tukey FFT on `re`/`im`.
  private func fftInPlace() {
    var j = 0
    for i in 1..<n {
      var bit = n >> 1
      while (j & bit) != 0 {
        j ^= bit
        bit >>= 1
      }
      j ^= bit
      if i < j {
        re.swapAt(i, j)
        im.swapAt(i, j)
      }
    }
    var len = 2
    while len <= n {
      let half = len >> 1
      let ang = -2.0 * Float.pi / Float(len)
      let wLenRe = cosf(ang)
      let wLenIm = sinf(ang)
      var i = 0
      while i < n {
        var wRe: Float = 1
        var wIm: Float = 0
        for k in 0..<half {
          let uRe = re[i + k]
          let uIm = im[i + k]
          let vRe = re[i + k + half] * wRe - im[i + k + half] * wIm
          let vIm = re[i + k + half] * wIm + im[i + k + half] * wRe
          re[i + k] = uRe + vRe
          im[i + k] = uIm + vIm
          re[i + k + half] = uRe - vRe
          im[i + k + half] = uIm - vIm
          let nextWRe = wRe * wLenRe - wIm * wLenIm
          wIm = wRe * wLenIm + wIm * wLenRe
          wRe = nextWRe
        }
        i += len
      }
      len <<= 1
    }
  }
}

/// Analysis frames waiting for the speaker. Decoding runs ahead of what is audible, so each frame
/// is keyed by its position on the playback timeline and released only once playback reaches it.
struct PlayedSampleQueue {
  private var frames: [Int64]
  private var samples: [AudioAnalysisSample]
  private var start = 0
  private(set) var count = 0

  init(capacity: Int = 512) {
    frames = [Int64](repeating: 0, count: capacity)
    samples = [AudioAnalysisSample](repeating: .silent, count: capacity)
  }

  /// Appends a frame. When full, the oldest frame is dropped.
  mutating func push(frame: Int64, sample: AudioAnalysisSample) {
    let capacity = frames.count
    if count == capacity {
      start = (start + 1) % capacity
      count -= 1
    }
    let index = (start + count) % capacity
    frames[index] = frame
    samples[index] = sample
    count += 1
  }

  /// Removes every frame at or before `playedFrame` and returns the latest of them.
  mutating func take(upTo playedFrame: Int64) -> AudioAnalysisSample? {
    var latest: AudioAnalysisSample?
    while count > 0, frames[start] <= playedFrame {
      latest = samples[start]
      start = (start + 1) % frames.count
      count -= 1
    }
    return latest
  }

  mutating func clear() {
    start = 0
    count = 0
  }
}

/// What a playback channel is doing, as reported to JavaScript (`VoiceAudioState`).
enum AudioPlaybackPhase: String {
  case idle
  case loading
  case playing
  case paused
  case interrupted
  case ended
  case failed
}

/// The playback decision for one channel, shared by both platforms.
///
/// - The app asks to play (`wanted`); output runs only while nothing holds it.
/// - A system interruption (call, alarm, transient focus loss) holds playback and releases it when
///   the system says playback may resume.
/// - Losing the output (headphones unplugged, permanent focus loss) or an interruption that ends
///   without permission to resume latches the hold: playback stays paused until the app asks again,
///   that is, `playing` goes false and back to true.
/// - The end of a clip that does not loop, and a failure, also wait for the app to ask again.
struct AudioPlaybackControl {
  enum Hold: Equatable {
    case none
    case transient
    case latched
  }

  private(set) var wanted = false
  private(set) var hold = Hold.none
  private(set) var ended = false
  private(set) var failed = false
  private(set) var started = false
  /// The source is being resolved, downloaded or decoded.
  var loading = false
  /// Audio is reaching the output.
  private(set) var running = false

  /// Whether the output should be playing now.
  var shouldRun: Bool { wanted && hold == .none && !ended && !failed }

  /// `restart` is true when a subscriber's `playing` went from false to true: it clears a latched
  /// hold, an ended clip and a failure.
  mutating func request(wanted: Bool, restart: Bool) {
    if restart {
      hold = .none
      ended = false
      failed = false
    }
    self.wanted = wanted
  }

  mutating func interruptionBegan() {
    if hold == .none { hold = .transient }
  }

  mutating func interruptionEnded(shouldResume: Bool) {
    if hold == .transient { hold = shouldResume ? .none : .latched }
  }

  mutating func outputLost() {
    hold = .latched
  }

  mutating func setRunning(_ value: Bool) {
    running = value
    if value {
      started = true
      loading = false
    }
  }

  mutating func finished() {
    ended = true
    running = false
  }

  mutating func fail() {
    failed = true
    running = false
    loading = false
  }

  var phase: AudioPlaybackPhase {
    if failed { return .failed }
    if ended { return .ended }
    if hold != .none { return .interrupted }
    if !wanted { return started ? .paused : .idle }
    if running { return .playing }
    return .loading
  }
}

/// A playback stream that subscribers share by channel.
protocol AudioChannelSession: AnyObject {
  var source: String { get }
  /// Stops the current source and starts over with another one. Subscribers stay attached.
  func replaceSource(_ source: String)
  /// `loop` nil keeps the current setting.
  func apply(loop: Bool?, wanted: Bool, restart: Bool)
  func shutdown()
}

/// Subscriber and channel bookkeeping. Effects without a channel get their own stream; effects on
/// one channel share a stream.
///
/// Source switching on a shared channel: when a subscriber joins with, or changes to, a source that
/// differs from the channel's, the channel switches and every subscriber follows the new source.
/// A subscriber that re-applies the source it already declared never switches the channel back.
final class AudioChannelRegistry<Session: AudioChannelSession> {
  private struct Subscriber {
    var key: String
    var source: String
    var requested: Bool
    var visible: Bool
  }

  private let makeSession: (String) -> Session
  private var subscribers: [Int: Subscriber] = [:]
  private(set) var sessions: [String: Session] = [:]

  init(makeSession: @escaping (String) -> Session) {
    self.makeSession = makeSession
  }

  /// `requested` is the app's `playing`; `visible` is false while the view has no window or the app
  /// is in the background.
  func update(
    id: Int,
    mode: String,
    source: String,
    requested: Bool,
    visible: Bool,
    loop: Bool,
    channel: String
  ) {
    let trimmed = source.trimmingCharacters(in: .whitespacesAndNewlines)
    guard mode == "playback", !trimmed.isEmpty else {
      detach(id: id)
      return
    }
    let trimmedChannel = channel.trimmingCharacters(in: .whitespacesAndNewlines)
    let key = trimmedChannel.isEmpty ? "view:\(id)" : "channel:\(trimmedChannel)"
    var previous = subscribers[id]
    if let old = previous, old.key != key {
      detach(id: id)
      previous = nil
    }
    if let session = sessions[key] {
      if session.source != trimmed && previous?.source != trimmed {
        session.replaceSource(trimmed)
      }
    } else {
      sessions[key] = makeSession(trimmed)
    }
    let restart = requested && previous?.requested == false
    subscribers[id] = Subscriber(key: key, source: trimmed, requested: requested, visible: visible)
    sessions[key]?.apply(loop: loop, wanted: wants(key), restart: restart)
  }

  func detach(id: Int) {
    guard let subscriber = subscribers.removeValue(forKey: id), let session = sessions[subscriber.key] else {
      return
    }
    if subscribers.values.contains(where: { $0.key == subscriber.key }) {
      session.apply(loop: nil, wanted: wants(subscriber.key), restart: false)
    } else {
      sessions.removeValue(forKey: subscriber.key)
      session.shutdown()
    }
  }

  func session(for id: Int) -> Session? {
    subscribers[id].flatMap { sessions[$0.key] }
  }

  func subscriberIds(of session: Session) -> [Int] {
    subscribers.compactMap { id, subscriber in sessions[subscriber.key] === session ? id : nil }.sorted()
  }

  private func wants(_ key: String) -> Bool {
    subscribers.values.contains { $0.key == key && $0.requested && $0.visible }
  }
}

/// Analysis frames and the playback position, shared between the session's queue (which decodes
/// ahead and tears playback down) and the main thread (which draws). A frame is released only when
/// the player has rendered it and the output latency has passed, so the effect follows what is
/// audible. `position` reads the player's rendered frame at the given file rate.
final class PlaybackTimeline<Player: AnyObject> {
  private let lock = NSLock()
  private let position: (Player, Double) -> Int64?
  private var pending = PlayedSampleQueue()
  private var player: Player?
  private var generation = 0
  private var latencyFrames: Int64 = 0
  private var rate: Double = 44100
  private var last = AudioAnalysisSample.silent
  private var phase = AudioPlaybackPhase.idle

  /// Test seam: runs on the resetting thread when `reset` has to wait for a `sample()` in flight.
  var onResetContended: (() -> Void)?

  init(position: @escaping (Player, Double) -> Int64?) {
    self.position = position
  }

  var currentPhase: AudioPlaybackPhase {
    lock.lock()
    defer { lock.unlock() }
    return phase
  }

  func setPhase(_ next: AudioPlaybackPhase) {
    lock.lock()
    phase = next
    if next != .playing { last = .silent }
    lock.unlock()
  }

  /// Starts a new generation for `player` (nil detaches) and returns its token for `push`.
  @discardableResult
  func reset(player: Player?, latencyFrames: Int64, rate: Double = 44100) -> Int {
    if !lock.try() {
      onResetContended?()
      lock.lock()
    }
    defer { lock.unlock() }
    generation &+= 1
    pending.clear()
    self.player = player
    self.latencyFrames = latencyFrames
    self.rate = rate
    last = .silent
    return generation
  }

  /// Queues a frame analyzed for `generation`; frames from an older generation are dropped.
  func push(generation: Int, frame: Int64, sample: AudioAnalysisSample) {
    lock.lock()
    if generation == self.generation { pending.push(frame: frame, sample: sample) }
    lock.unlock()
  }

  /// The frame for what is audible now. Called on the main thread once per drawn frame.
  ///
  /// The player is read under the same lock `reset` takes, and the session resets before it stops
  /// the player, so teardown waits for a read in flight and the position always belongs to the
  /// generation whose frames it consumes.
  func sample() -> AudioAnalysisSample {
    lock.lock()
    defer { lock.unlock() }
    guard phase == .playing, let player, let played = position(player, rate) else { return last }
    if let next = pending.take(upTo: played - latencyFrames) { last = next }
    return last
  }
}
