internal import Foundation

// Runs `ios/effects/EffectAudioModel.swift` on the host: playback control, the played-sample queue,
// channel bookkeeping and the spectrum analyzer. `test/android/EffectAudioModelTest.kt` mirrors it.

private final class FakeSession: AudioChannelSession {
  private(set) var source: String
  var replaced: [String] = []
  var applied: [(loop: Bool?, wanted: Bool, restart: Bool)] = []
  var closed = false

  init(source: String) { self.source = source }

  func replaceSource(_ source: String) {
    self.source = source
    replaced.append(source)
  }

  func apply(loop: Bool?, wanted: Bool, restart: Bool) {
    applied.append((loop, wanted, restart))
  }

  func shutdown() { closed = true }
}

@main
struct EffectAudioModelMain {
  static func main() {
    control()
    queue()
    channels()
    analyzer()
    timelineTeardownWaitsForSample()
    timelineDropsOlderGenerations()
    print("effect audio model ok")
  }

  static func control() {
    var c = AudioPlaybackControl()
    precondition(c.phase == .idle)
    c.request(wanted: true, restart: true)
    precondition(c.shouldRun && c.phase == .loading)
    c.setRunning(true)
    precondition(c.phase == .playing)

    // A call holds playback and hands it back when the system allows resuming.
    c.interruptionBegan()
    precondition(!c.shouldRun && c.phase == .interrupted)
    c.interruptionEnded(shouldResume: true)
    precondition(c.shouldRun)

    // An interruption that ends without permission to resume waits for the app.
    c.interruptionBegan()
    c.interruptionEnded(shouldResume: false)
    precondition(!c.shouldRun && c.phase == .interrupted)
    c.request(wanted: true, restart: false)
    precondition(!c.shouldRun, "re-applying playing: true must not resume a latched hold")
    c.request(wanted: false, restart: false)
    c.request(wanted: true, restart: true)
    precondition(c.shouldRun)

    // Headphones unplugged: paused until the app asks again, even if an interruption ends later.
    c.outputLost()
    c.interruptionEnded(shouldResume: true)
    precondition(!c.shouldRun && c.phase == .interrupted)
    c.request(wanted: true, restart: true)
    precondition(c.shouldRun)

    // The end of a clip and a failure report themselves and stop the output.
    c.setRunning(true)
    c.finished()
    precondition(!c.shouldRun && !c.running && c.phase == .ended)
    c.request(wanted: true, restart: true)
    c.fail()
    precondition(!c.shouldRun && c.phase == .failed)
    c.request(wanted: false, restart: false)
    precondition(c.phase == .failed)
    c.request(wanted: true, restart: true)
    precondition(c.shouldRun)
    c.setRunning(true)
    c.request(wanted: false, restart: false)
    c.setRunning(false)
    precondition(c.phase == .paused)
  }

  static func queue() {
    var q = PlayedSampleQueue(capacity: 4)
    let a = AudioAnalysisSample(level: 0.1)
    let b = AudioAnalysisSample(level: 0.2)
    let c = AudioAnalysisSample(level: 0.3)
    q.push(frame: 512, sample: a)
    q.push(frame: 1024, sample: b)
    q.push(frame: 1536, sample: c)
    // Nothing is released before the speaker reaches it.
    precondition(q.take(upTo: 511) == nil)
    precondition(q.take(upTo: 1100) == b && q.count == 1)
    precondition(q.take(upTo: 1100) == nil)
    precondition(q.take(upTo: 9999) == c && q.count == 0)
    for i in 0..<6 { q.push(frame: Int64(i), sample: AudioAnalysisSample(level: Double(i))) }
    precondition(q.count == 4)
    precondition(q.take(upTo: 1) == nil, "the oldest frames are dropped when the queue is full")
    precondition(q.take(upTo: 5)?.level == 5)
    q.push(frame: 1, sample: a)
    q.clear()
    precondition(q.count == 0 && q.take(upTo: 100) == nil)
  }

  static func channels() {
    var made: [FakeSession] = []
    let registry = AudioChannelRegistry<FakeSession> { source in
      let session = FakeSession(source: source)
      made.append(session)
      return session
    }
    // Without a channel each view gets its own stream.
    registry.update(id: 1, mode: "playback", source: "a.m4a", requested: true, visible: true, loop: false, channel: "")
    registry.update(id: 2, mode: "playback", source: "a.m4a", requested: true, visible: true, loop: false, channel: "")
    precondition(made.count == 2)
    registry.detach(id: 1)
    registry.detach(id: 2)
    precondition(made.allSatisfy(\.closed))

    // Two subscribers share a channel.
    made = []
    registry.update(id: 3, mode: "playback", source: "a.m4a", requested: true, visible: true, loop: false, channel: "c")
    registry.update(id: 4, mode: "playback", source: "a.m4a", requested: false, visible: true, loop: false, channel: "c")
    precondition(made.count == 1)
    let shared = made[0]
    precondition(shared.applied.last?.wanted == true)

    // One subscriber switches the source: the same stream switches, and both stay on it.
    registry.update(id: 4, mode: "playback", source: "b.m4a", requested: false, visible: true, loop: false, channel: "c")
    precondition(made.count == 1 && shared.replaced == ["b.m4a"] && shared.source == "b.m4a")
    precondition(registry.session(for: 3) === shared && registry.session(for: 4) === shared)
    precondition(registry.subscriberIds(of: shared) == [3, 4])
    // The other subscriber re-applying its old source does not switch the channel back.
    registry.update(id: 3, mode: "playback", source: "a.m4a", requested: true, visible: true, loop: false, channel: "c")
    precondition(shared.replaced == ["b.m4a"])
    // A third subscriber joining with another source switches everyone again.
    registry.update(id: 5, mode: "playback", source: "c.m4a", requested: false, visible: true, loop: false, channel: "c")
    precondition(shared.replaced == ["b.m4a", "c.m4a"] && registry.subscriberIds(of: shared) == [3, 4, 5])

    // The stream plays while any visible subscriber asks; a hidden one does not count.
    registry.update(id: 3, mode: "playback", source: "a.m4a", requested: true, visible: false, loop: false, channel: "c")
    precondition(shared.applied.last?.wanted == false)
    registry.update(id: 4, mode: "playback", source: "c.m4a", requested: true, visible: true, loop: false, channel: "c")
    precondition(shared.applied.last?.wanted == true && shared.applied.last?.restart == true)

    // Detaching one subscriber keeps the stream for the others; the last one closes it.
    registry.detach(id: 4)
    precondition(!shared.closed && shared.applied.last?.wanted == false)
    registry.update(id: 5, mode: "manual", source: "", requested: false, visible: true, loop: false, channel: "c")
    precondition(!shared.closed)
    registry.detach(id: 3)
    precondition(shared.closed && registry.sessions.isEmpty)
  }

  static func analyzer() {
    let rate = 48_000.0
    func run(_ hz: Double, amplitude: Float) -> [(Int64, AudioAnalysisSample)] {
      let a = AudioSpectrumAnalyzer()
      let count = 4096
      let tone = (0..<count).map { amplitude * Float(sin(2 * Double.pi * hz * Double($0) / rate)) }
      var frames: [(Int64, AudioAnalysisSample)] = []
      tone.withUnsafeBufferPointer { p in
        // Two pushes check that frames keep their timeline position across calls.
        a.push(mono: p.baseAddress!, count: 1000, sampleRate: rate, startFrame: 10_000) { frames.append(($0, $1)) }
        a.push(mono: p.baseAddress! + 1000, count: count - 1000, sampleRate: rate, startFrame: 11_000) {
          frames.append(($0, $1))
        }
      }
      return frames
    }
    let low = run(150, amplitude: 0.5)
    // A frame every 512 samples once the first 1024 are in, keyed at the window center.
    precondition(low.map(\.0) == [10_512, 11_024, 11_536, 12_048, 12_560, 13_072, 13_584], "\(low.map(\.0))")
    let l = low.last!.1
    precondition(l.low > 0.8 && l.high < 0.2 && l.level > 0.5, "\(l)")
    let high = run(4_000, amplitude: 0.5).last!.1
    precondition(high.high > 0.8 && high.low < 0.2, "\(high)")
    let silent = AudioSpectrumAnalyzer()
    var silence = [Float](repeating: 0, count: 1024)
    var out: AudioAnalysisSample?
    silence.withUnsafeMutableBufferPointer { p in
      silent.push(mono: p.baseAddress!, count: 1024, sampleRate: rate, startFrame: 0) { out = $1 }
    }
    precondition(out == .silent, "\(String(describing: out))")
  }

  /// The interleaving from the review: the main thread's `sample()` is reading the old player when
  /// the queue tears playback down and starts the next one. Teardown must wait for the read, and the
  /// old position must never consume frames queued for the new playback.
  static func timelineTeardownWaitsForSample() {
    final class FakePlayer {
      var frame: Int64
      init(_ frame: Int64) { self.frame = frame }
    }
    final class Flag: @unchecked Sendable { var value = false }
    let old = FakePlayer(1_000_000)
    let next = FakePlayer(0)
    let entered = DispatchSemaphore(value: 0)
    let release = DispatchSemaphore(value: 0)
    let outcome = DispatchSemaphore(value: 0)
    let contended = Flag()
    let timeline = PlaybackTimeline<FakePlayer> { player, _ in
      if player === old {
        // Park the read of the old player mid-flight.
        entered.signal()
        release.wait()
      }
      return player.frame
    }
    let a = AudioAnalysisSample(level: 0.25)
    let b = AudioAnalysisSample(level: 0.75)
    let first = timeline.reset(player: old, latencyFrames: 0)
    timeline.setPhase(.playing)
    timeline.push(generation: first, frame: 0, sample: a)
    timeline.onResetContended = {
      contended.value = true
      outcome.signal()
    }

    let done = DispatchGroup()
    DispatchQueue.global().async(group: done) { _ = timeline.sample() }
    entered.wait()
    DispatchQueue.global().async(group: done) {
      timeline.reset(player: nil, latencyFrames: 0)  // teardownPlayback()
      let second = timeline.reset(player: next, latencyFrames: 0)  // the next schedule(from:)
      timeline.push(generation: second, frame: 512, sample: b)
      outcome.signal()
    }
    outcome.wait()
    precondition(contended.value, "teardown ran while sample() was still reading the old player")
    release.signal()
    done.wait()

    timeline.onResetContended = nil
    precondition(timeline.sample() == .silent, "the old player's position consumed the new playback's frames")
    next.frame = 600
    precondition(timeline.sample() == b)
  }

  /// A frame analyzed for a playback that has since been torn down never reaches the new one.
  static func timelineDropsOlderGenerations() {
    final class FakePlayer {
      var frame: Int64 = 0
    }
    let player = FakePlayer()
    let timeline = PlaybackTimeline<FakePlayer> { player, _ in player.frame }
    timeline.setPhase(.playing)
    let first = timeline.reset(player: player, latencyFrames: 0)
    let second = timeline.reset(player: player, latencyFrames: 0)
    timeline.push(generation: first, frame: 0, sample: AudioAnalysisSample(level: 0.25))
    precondition(timeline.sample() == .silent, "a frame from an older generation was played")
    timeline.push(generation: second, frame: 0, sample: AudioAnalysisSample(level: 0.75))
    precondition(timeline.sample().level == 0.75)
  }
}
