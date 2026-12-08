internal import AVFoundation
internal import Foundation
internal import os

private let audioLog = Logger(subsystem: "nitroui-kit", category: "effect-audio")

/// Frames the player has rendered since `play()`, counted at `rate` (the file's sample rate).
/// The player reports its time at the output rate, which differs whenever the hardware runs at
/// another rate (48 kHz output for a 44.1 kHz file), so it is converted before it is compared.
private func playerFrame(_ node: AVAudioPlayerNode, rate: Double) -> Int64? {
  guard let render = node.lastRenderTime, render.isSampleTimeValid,
    let time = node.playerTime(forNodeTime: render), time.isSampleTimeValid, time.sampleRate > 0
  else { return nil }
  return Int64((Double(time.sampleTime) * rate / time.sampleRate).rounded())
}

/// Plays one source through `AVAudioEngine` and analyzes the same PCM it schedules.
///
/// Every engine, file and buffer operation runs on one serial queue; the main thread only posts
/// work to it and reads the lock-protected `timeline`. Player callbacks hop onto the queue and are
/// dropped when their generation is stale, so teardown never races a callback.
private final class PlaybackSession: AudioChannelSession {
  private static let bufferFrames: AVAudioFrameCount = 4096
  private static let bufferCount = 4

  /// Main thread.
  private(set) var source: String
  /// Main thread. Receives every phase change.
  var onPhaseChange: ((AudioPlaybackPhase) -> Void)?
  let timeline = PlaybackTimeline<AVAudioPlayerNode>(position: playerFrame)

  private let queue = DispatchQueue(label: "nitroui.effects.audio-playback", qos: .userInitiated)

  // Everything below is confined to `queue`.
  private var queuedSource: String
  private var control = AudioPlaybackControl()
  private var loop = false
  private var closed = false
  private var reportedPhase = AudioPlaybackPhase.idle
  private var sourceGeneration = 0
  private var playerGeneration = 0
  /// The timeline generation analysis frames are pushed for.
  private var timelineGeneration = 0
  private var resolvedURL: URL?
  private var temporaryURL: URL?
  private var download: URLSessionDownloadTask?
  private var engine: AVAudioEngine?
  private var player: AVAudioPlayerNode?
  private var file: AVAudioFile?
  private var buffers: [AVAudioPCMBuffer] = []
  private var mono: [Float] = []
  private let analyzer = AudioSpectrumAnalyzer()
  private var scheduledFrames: Int64 = 0
  private var segments: [(player: Int64, file: Int64, count: Int64)] = []
  private var reachedEnd = false
  private var sessionObservers: [NSObjectProtocol] = []
  private var engineObserver: NSObjectProtocol?

  init(source: String) {
    self.source = source
    queuedSource = source
    queue.async { self.observeSession() }
  }

  // MARK: Main-thread API

  func replaceSource(_ next: String) {
    source = next
    queue.async {
      guard !self.closed else { return }
      let wanted = self.control.wanted
      self.teardownPlayback()
      self.discardSource()
      self.queuedSource = next
      self.control = AudioPlaybackControl()
      self.control.request(wanted: wanted, restart: false)
      self.reconcile()
    }
  }

  func apply(loop: Bool?, wanted: Bool, restart: Bool) {
    queue.async {
      guard !self.closed else { return }
      if let loop { self.loop = loop }
      self.control.request(wanted: wanted, restart: restart)
      self.reconcile()
    }
  }

  func shutdown() {
    // The block keeps the session alive until teardown has finished on the queue.
    queue.async {
      self.closed = true
      self.teardownPlayback()
      self.discardSource()
      self.sessionObservers.forEach(NotificationCenter.default.removeObserver)
      self.sessionObservers = []
      self.timeline.setPhase(.idle)
    }
  }

  // MARK: Queue

  private func reconcile() {
    guard !closed else { return }
    if control.shouldRun {
      ensurePlaying()
    } else {
      pauseOutput()
    }
    publishPhase()
  }

  private func publishPhase() {
    let phase = control.phase
    timeline.setPhase(phase)
    guard phase != reportedPhase else { return }
    reportedPhase = phase
    audioLog.info("Effect audio phase \(phase.rawValue, privacy: .public)")
    DispatchQueue.main.async { [weak self] in self?.onPhaseChange?(phase) }
  }

  private func ensurePlaying() {
    if engine != nil, player != nil {
      resumeOutput()
      return
    }
    if let url = resolvedURL ?? Self.resolveLocalURL(queuedSource) {
      resolvedURL = url
      open(url)
      return
    }
    startDownload()
  }

  private func open(_ url: URL) {
    do {
      file = try AVAudioFile(forReading: url)
      try buildEngine(startingAt: 0)
    } catch {
      fail("could not play \(url.lastPathComponent): \(error.localizedDescription)")
    }
  }

  private func startDownload() {
    guard download == nil else { return }
    guard let remote = URL(string: queuedSource), remote.scheme == "http" || remote.scheme == "https" else {
      fail("no bundled resource, file or URL matches the audio source")
      return
    }
    control.loading = true
    let generation = sourceGeneration
    let ext = remote.pathExtension.isEmpty ? "m4a" : remote.pathExtension
    let task = URLSession.shared.downloadTask(with: remote) { [weak self] location, response, error in
      // `location` is deleted when this handler returns, so it is moved before hopping queues.
      var moved: URL?
      let status = (response as? HTTPURLResponse)?.statusCode ?? 200
      if let location, error == nil, (200..<300).contains(status) {
        let destination = FileManager.default.temporaryDirectory
          .appendingPathComponent("nitroui-audio-\(UUID().uuidString).\(ext)")
        if (try? FileManager.default.moveItem(at: location, to: destination)) != nil { moved = destination }
      }
      guard let self else {
        if let moved { try? FileManager.default.removeItem(at: moved) }
        return
      }
      self.queue.async {
        guard !self.closed, self.sourceGeneration == generation else {
          if let moved { try? FileManager.default.removeItem(at: moved) }
          return
        }
        self.download = nil
        guard let moved else {
          self.fail("download failed (status \(status)): \(error?.localizedDescription ?? "no file")")
          return
        }
        self.temporaryURL = moved
        self.resolvedURL = moved
        self.control.loading = false
        self.reconcile()
      }
    }
    download = task
    task.resume()
  }

  private func buildEngine(startingAt fileFrame: Int64) throws {
    guard let file else { return }
    configureAudioSession()
    let engine = AVAudioEngine()
    let player = AVAudioPlayerNode()
    engine.attach(player)
    let format = file.processingFormat
    engine.connect(player, to: engine.mainMixerNode, format: format)
    engine.prepare()
    try Self.start(engine)
    self.engine = engine
    self.player = player
    engineObserver = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { [weak self] _ in
      self?.queue.async { self?.engineConfigurationChanged() }
    }
    buffers = (0..<Self.bufferCount).compactMap { _ in
      AVAudioPCMBuffer(pcmFormat: format, frameCapacity: Self.bufferFrames)
    }
    mono = [Float](repeating: 0, count: Int(Self.bufferFrames))
    schedule(from: fileFrame)
  }

  /// Starts the player timeline over and schedules the buffer pool from `fileFrame`.
  private func schedule(from fileFrame: Int64) {
    guard let file, let player else { return }
    playerGeneration &+= 1
    scheduledFrames = 0
    segments = []
    reachedEnd = false
    analyzer.reset()
    let session = AVAudioSession.sharedInstance()
    let latency = Int64(((session.outputLatency + session.ioBufferDuration) * file.processingFormat.sampleRate).rounded())
    timelineGeneration = timeline.reset(
      player: player, latencyFrames: max(latency, 0), rate: file.processingFormat.sampleRate)
    file.framePosition = min(max(fileFrame, 0), file.length)
    for buffer in buffers { scheduleNext(buffer) }
    guard scheduledFrames > 0 else {
      // Nothing left to play (an empty file, or a rebuild at the very end).
      teardownPlayback()
      control.finished()
      return
    }
    if control.shouldRun {
      player.play()
      control.setRunning(true)
    }
  }

  private func scheduleNext(_ buffer: AVAudioPCMBuffer) {
    guard let file, let player, !reachedEnd else { return }
    if file.framePosition >= file.length {
      guard loop else {
        reachedEnd = true
        return
      }
      file.framePosition = 0
    }
    do {
      try file.read(into: buffer, frameCount: Self.bufferFrames)
    } catch {
      fail("could not decode audio: \(error.localizedDescription)")
      return
    }
    let frames = Int64(buffer.frameLength)
    guard frames > 0 else {
      reachedEnd = true
      return
    }
    // After an underrun the next buffer starts at the current player time, not right after the last.
    if control.running, let now = playerFrame(player, rate: file.processingFormat.sampleRate),
      now > scheduledFrames
    {
      scheduledFrames = now
    }
    analyze(buffer, startFrame: scheduledFrames)
    segments.append((player: scheduledFrames, file: file.framePosition - frames, count: frames))
    if segments.count > Self.bufferCount * 4 { segments.removeFirst() }
    scheduledFrames += frames
    let generation = playerGeneration
    let isLast = !loop && file.framePosition >= file.length
    if isLast {
      reachedEnd = true
      // `.dataPlayedBack` fires once the last sample has left the speaker, so the end is not cut.
      player.scheduleBuffer(buffer, at: nil, options: [], completionCallbackType: .dataPlayedBack) { [weak self] _ in
        self?.queue.async { self?.lastBufferPlayed(generation) }
      }
    } else {
      player.scheduleBuffer(buffer, at: nil, options: [], completionCallbackType: .dataConsumed) { [weak self] _ in
        self?.queue.async {
          guard let self, self.playerGeneration == generation, !self.closed else { return }
          self.scheduleNext(buffer)
        }
      }
    }
  }

  private func analyze(_ buffer: AVAudioPCMBuffer, startFrame: Int64) {
    guard let channels = buffer.floatChannelData else { return }
    let frames = Int(buffer.frameLength)
    let channelCount = max(1, Int(buffer.format.channelCount))
    let inverse = 1 / Float(channelCount)
    for i in 0..<frames {
      var sum: Float = 0
      for channel in 0..<channelCount { sum += channels[channel][i] }
      mono[i] = sum * inverse
    }
    let timeline = self.timeline
    let generation = timelineGeneration
    mono.withUnsafeBufferPointer { pointer in
      guard let base = pointer.baseAddress else { return }
      analyzer.push(mono: base, count: frames, sampleRate: buffer.format.sampleRate, startFrame: startFrame) {
        timeline.push(generation: generation, frame: $0, sample: $1)
      }
    }
  }

  private func lastBufferPlayed(_ generation: Int) {
    guard generation == playerGeneration, !closed else { return }
    teardownPlayback()
    control.finished()
    publishPhase()
  }

  private func pauseOutput() {
    if let player, player.isPlaying { player.pause() }
    if let engine, engine.isRunning { engine.pause() }
    control.setRunning(false)
  }

  private func resumeOutput() {
    guard let engine, let player else { return }
    if !engine.isRunning {
      do {
        configureAudioSession()
        try Self.start(engine)
      } catch {
        fail("could not restart the audio engine: \(error.localizedDescription)")
        return
      }
    }
    if !player.isPlaying { player.play() }
    control.setRunning(true)
  }

  /// The output changed (route, sample rate, channel count). The engine has stopped itself, so it is
  /// rebuilt at the frame that was audible, and plays on only if nothing holds playback.
  private func engineConfigurationChanged() {
    guard !closed, engine != nil else { return }
    let frame = audibleFileFrame()
    rebuild(at: frame)
  }

  private func rebuild(at frame: Int64) {
    let keptFile = file
    teardownPlayback()
    guard let keptFile else { return }
    file = keptFile
    do {
      try buildEngine(startingAt: frame)
    } catch {
      fail("could not rebuild the audio engine: \(error.localizedDescription)")
      return
    }
    reconcile()
  }

  /// The file frame now audible, from the scheduled segments and the player time.
  private func audibleFileFrame() -> Int64 {
    guard let player, let file, let played = playerFrame(player, rate: file.processingFormat.sampleRate) else {
      return segments.first?.file ?? 0
    }
    for segment in segments where played >= segment.player && played < segment.player + segment.count {
      return segment.file + (played - segment.player)
    }
    return segments.first?.file ?? 0
  }

  private func teardownPlayback() {
    playerGeneration &+= 1
    // Detach the drawing side first: this waits for a `sample()` reading the player, so the main
    // thread never reads a player that is stopping, and frames of this playback are dropped.
    timelineGeneration = timeline.reset(player: nil, latencyFrames: 0)
    if let engineObserver { NotificationCenter.default.removeObserver(engineObserver) }
    engineObserver = nil
    player?.stop()
    engine?.stop()
    if let player, let engine, player.engine === engine { engine.detach(player) }
    player = nil
    engine = nil
    file = nil
    buffers = []
    segments = []
    control.setRunning(false)
  }

  /// Forgets the resolved source and deletes a downloaded copy.
  private func discardSource() {
    sourceGeneration &+= 1
    download?.cancel()
    download = nil
    if let temporaryURL { try? FileManager.default.removeItem(at: temporaryURL) }
    temporaryURL = nil
    resolvedURL = nil
    control.loading = false
  }

  private func fail(_ message: String) {
    audioLog.error("Effect audio playback failed: \(message, privacy: .public)")
    teardownPlayback()
    discardSource()
    control.fail()
    publishPhase()
  }

  // MARK: System events

  private func observeSession() {
    let center = NotificationCenter.default
    let audioSession = AVAudioSession.sharedInstance()
    sessionObservers.append(center.addObserver(
      forName: AVAudioSession.interruptionNotification, object: audioSession, queue: nil
    ) { [weak self] note in
      let info = note.userInfo ?? [:]
      let type = (info[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
      let options = AVAudioSession.InterruptionOptions(rawValue: info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
      self?.queue.async { self?.interrupted(type: type, options: options) }
    })
    sessionObservers.append(center.addObserver(
      forName: AVAudioSession.routeChangeNotification, object: audioSession, queue: nil
    ) { [weak self] note in
      let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
      let reason = AVAudioSession.RouteChangeReason(rawValue: raw)
      self?.queue.async { self?.routeChanged(reason) }
    })
    sessionObservers.append(center.addObserver(
      forName: AVAudioSession.mediaServicesWereResetNotification, object: audioSession, queue: nil
    ) { [weak self] _ in
      self?.queue.async { self?.mediaServicesReset() }
    })
  }

  private func interrupted(
    type: AVAudioSession.InterruptionType?, options: AVAudioSession.InterruptionOptions
  ) {
    guard !closed, let type else { return }
    switch type {
    case .began:
      guard control.wanted else { return }
      control.interruptionBegan()
    case .ended:
      control.interruptionEnded(shouldResume: options.contains(.shouldResume))
    @unknown default:
      return
    }
    reconcile()
  }

  private func routeChanged(_ reason: AVAudioSession.RouteChangeReason?) {
    audioLog.info("Effect audio route change \(reason?.rawValue ?? 0, privacy: .public)")
    // Headphones unplugged or a Bluetooth device gone: never move speech to the speaker unasked.
    guard !closed, reason == .oldDeviceUnavailable, control.running || control.wanted else { return }
    control.outputLost()
    reconcile()
  }

  private func mediaServicesReset() {
    guard !closed, file != nil else { return }
    rebuild(at: audibleFileFrame())
  }

  // MARK: Helpers

  /// Leaves an app-chosen category alone (for example `playAndRecord` for a voice assistant) and
  /// only moves the default ambient categories to playback.
  private func configureAudioSession() {
    let audioSession = AVAudioSession.sharedInstance()
    if audioSession.category == .soloAmbient || audioSession.category == .ambient {
      try? audioSession.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    }
    try? audioSession.setActive(true)
  }

  private static func start(_ engine: AVAudioEngine) throws {
    do {
      try engine.start()
    } catch {
      // One retry after reactivating the session covers a session another app just released.
      try? AVAudioSession.sharedInstance().setActive(true)
      try engine.start()
    }
  }

  private static func resolveLocalURL(_ source: String) -> URL? {
    if source.hasPrefix("file://"), let url = URL(string: source) {
      return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }
    if source.hasPrefix("/") {
      return FileManager.default.fileExists(atPath: source) ? URL(fileURLWithPath: source) : nil
    }
    let ns = source as NSString
    if !ns.pathExtension.isEmpty,
      let url = Bundle.main.url(forResource: ns.deletingPathExtension, withExtension: ns.pathExtension)
    {
      return url
    }
    for candidate in ["m4a", "mp3", "wav", "aac", "caf", "aiff"] {
      if let url = Bundle.main.url(forResource: source, withExtension: candidate) { return url }
    }
    return nil
  }
}

/// Shares playback streams between effects. Main thread only.
final class EffectAudioHub {
  static let shared = EffectAudioHub()

  private var nextId = 1
  private var handlers: [Int: (AudioPlaybackPhase) -> Void] = [:]
  private var delivered: [Int: AudioPlaybackPhase] = [:]
  private lazy var registry: AudioChannelRegistry<PlaybackSession> = AudioChannelRegistry { [unowned self] source in
    let session = PlaybackSession(source: source)
    session.onPhaseChange = { [weak self, weak session] phase in
      guard let self, let session else { return }
      for id in self.registry.subscriberIds(of: session) { self.deliver(phase, to: id) }
    }
    return session
  }

  private init() {
    #if DEBUG
    EffectAudioDebugEvents.install()
    #endif
  }

  func makeSubscriberId() -> Int {
    defer { nextId += 1 }
    return nextId
  }

  func update(
    subscriberId: Int,
    mode: String,
    source: String,
    requested: Bool,
    visible: Bool,
    loop: Bool,
    channel: String,
    onPhase: @escaping (AudioPlaybackPhase) -> Void
  ) {
    handlers[subscriberId] = onPhase
    registry.update(
      id: subscriberId, mode: mode, source: source, requested: requested, visible: visible, loop: loop,
      channel: channel)
    if let session = registry.session(for: subscriberId) {
      deliver(session.timeline.currentPhase, to: subscriberId)
    } else {
      delivered.removeValue(forKey: subscriberId)
    }
  }

  func detach(subscriberId: Int) {
    handlers.removeValue(forKey: subscriberId)
    delivered.removeValue(forKey: subscriberId)
    registry.detach(id: subscriberId)
  }

  func sample(for subscriberId: Int) -> AudioAnalysisSample? {
    registry.session(for: subscriberId)?.timeline.sample()
  }

  /// True only while audio is actually reaching the output.
  func isPlaying(for subscriberId: Int) -> Bool {
    registry.session(for: subscriberId)?.timeline.currentPhase == .playing
  }

  private func deliver(_ phase: AudioPlaybackPhase, to id: Int) {
    guard delivered[id] != phase else { return }
    delivered[id] = phase
    handlers[id]?(phase)
  }
}

#if DEBUG
/// Debug builds only: replays system audio events so the simulator can exercise the real handlers,
/// since it cannot place a call or unplug headphones. From the host:
/// `xcrun simctl spawn <device> notifyutil -p dev.nitroui.effects.audio.<event>`, where `<event>` is
/// `interruption-began`, `interruption-ended` (with `shouldResume`), `interruption-ended-no-resume`
/// or `route-device-unavailable`.
private enum EffectAudioDebugEvents {
  static let prefix = "dev.nitroui.effects.audio."
  static let events = [
    "interruption-began", "interruption-ended", "interruption-ended-no-resume", "route-device-unavailable",
  ]

  static func install() {
    let center = CFNotificationCenterGetDarwinNotifyCenter()
    for event in events {
      CFNotificationCenterAddObserver(
        center, nil,
        { _, _, name, _, _ in
          guard let raw = name?.rawValue as String? else { return }
          DispatchQueue.main.async { EffectAudioDebugEvents.post(String(raw.dropFirst(EffectAudioDebugEvents.prefix.count))) }
        },
        (prefix + event) as CFString, nil, .deliverImmediately)
    }
  }

  static func post(_ event: String) {
    let session = AVAudioSession.sharedInstance()
    let center = NotificationCenter.default
    audioLog.info("Effect audio debug event \(event, privacy: .public)")
    switch event {
    case "interruption-began":
      center.post(name: AVAudioSession.interruptionNotification, object: session, userInfo: [
        AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.began.rawValue,
      ])
    case "interruption-ended", "interruption-ended-no-resume":
      let options: AVAudioSession.InterruptionOptions = event == "interruption-ended" ? .shouldResume : []
      center.post(name: AVAudioSession.interruptionNotification, object: session, userInfo: [
        AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.ended.rawValue,
        AVAudioSessionInterruptionOptionKey: options.rawValue,
      ])
    case "route-device-unavailable":
      center.post(name: AVAudioSession.routeChangeNotification, object: session, userInfo: [
        AVAudioSessionRouteChangeReasonKey: AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue,
      ])
    default:
      return
    }
  }
}
#endif
