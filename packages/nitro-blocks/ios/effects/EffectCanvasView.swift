internal import Foundation
internal import Metal
internal import QuartzCore
internal import UIKit

/// Draws one effect with Metal. A display link advances the clock and the eased values and draws
/// a frame only while the view is on screen in a foreground app; with nothing left to move it
/// pauses until a prop changes.
final class EffectCanvasView: UIView {
  private enum RenderResult {
    case drawn
    case pending
    case unavailable
  }

  override class var layerClass: AnyClass { CAMetalLayer.self }
  private var metalLayer: CAMetalLayer { layer as! CAMetalLayer }

  var effect = "" {
    didSet { if effect != oldValue { requestFrame() } }
  }
  /// Sixteen floats: four straight RGBA colors.
  var colors: [Float] = Array(repeating: 1, count: 16)
  /// False keeps the clock still (reduced motion, paused or inactive).
  var animated = true
  var speed: Double = 1
  var strength: Double = 1
  var extent: Double = 0
  var shapeRadius: Double = 0
  var lineWidth: Double = 1
  var inset: Double = 0
  var count: Double = 1
  var dark = false
  var motion = EffectMotion()
  var manualLevel: Double = 0
  var manualBands: [Double] = []
  var audioMode = "manual"
  var audioSource = ""
  var audioPlaying = false
  var audioLoop = false
  var audioChannel = ""
  /// Receives the playback phase (`VoiceAudioState`) whenever it changes.
  var onAudioState: ((String) -> Void)?

  private let audioSubscriberId = EffectAudioHub.shared.makeSubscriberId()
  private var time: Double = 0
  private var link: CADisplayLink?
  private var lastTimestamp: CFTimeInterval?
  private var configured = false
  private var background = false
  private var observers: [NSObjectProtocol] = []
  /// Only playback audio drives frames: reduced motion or a paused clock, so 30 Hz is enough.
  private var audioOnly = false

  #if DEBUG
  private var frames = 0
  private var gpuMilliseconds: Double = 0
  private var gpuSamples = 0
  #endif

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true
    isOpaque = false
    backgroundColor = .clear
    metalLayer.device = EffectGPU.shared.device
    metalLayer.pixelFormat = .bgra8Unorm
    metalLayer.framebufferOnly = true
    metalLayer.isOpaque = false
    observe()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("EffectCanvasView is created in code.")
  }

  deinit {
    EffectAudioHub.shared.detach(subscriberId: audioSubscriberId)
    link?.invalidate()
    observers.forEach(NotificationCenter.default.removeObserver)
  }

  /// Applies new props. The first call jumps to the targets instead of easing from zero.
  func commit() {
    syncAudio()
    if !configured {
      configured = true
      applyAudioTargets()
      motion.settle()
    }
    requestFrame()
  }

  private func syncAudio() {
    EffectAudioHub.shared.update(
      subscriberId: audioSubscriberId,
      mode: audioMode,
      source: audioSource,
      requested: audioPlaying,
      visible: window != nil && !background,
      loop: audioLoop,
      channel: audioChannel
    ) { [weak self] phase in
      guard let self else { return }
      self.onAudioState?(phase.rawValue)
      // Wake the display link when audio starts; it pauses again once the level has settled.
      self.requestFrame()
    }
  }

  private func applyAudioTargets() {
    if audioMode == "playback" {
      // Paused, interrupted, ended or failed playback is silence, never the manual level.
      let sample = EffectAudioHub.shared.sample(for: audioSubscriberId) ?? .silent
      motion.levelTarget = sample.level
      motion.band0Target = sample.low
      motion.band1Target = sample.lowMid
      motion.band2Target = sample.highMid
      motion.band3Target = sample.high
      return
    }
    let lv = min(max(manualLevel, 0), 1)
    motion.levelTarget = lv
    if manualBands.count >= 4 {
      motion.band0Target = min(max(manualBands[0], 0), 1)
      motion.band1Target = min(max(manualBands[1], 0), 1)
      motion.band2Target = min(max(manualBands[2], 0), 1)
      motion.band3Target = min(max(manualBands[3], 0), 1)
    } else {
      motion.band0Target = lv
      motion.band1Target = lv
      motion.band2Target = lv
      motion.band3Target = lv
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    requestFrame()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    syncAudio()
    if window == nil {
      link?.invalidate()
      link = nil
      lastTimestamp = nil
    } else {
      requestFrame()
    }
  }

  /// Wakes the display link for at least one frame.
  func requestFrame() {
    guard window != nil, !background else { return }
    if link == nil {
      let link = CADisplayLink(target: DisplayLinkProxy(self), selector: #selector(DisplayLinkProxy.tick(_:)))
      link.add(to: .main, forMode: .common)
      self.link = link
    }
    link?.isPaused = false
    applyFrameRate(visible: true)
  }

  fileprivate func tick(_ link: CADisplayLink) {
    guard isOnScreen else {
      // Off screen: the clock stops and the link only polls for the view coming back.
      lastTimestamp = nil
      applyFrameRate(visible: false)
      return
    }
    let now = link.targetTimestamp
    let dt = lastTimestamp.map { min(max(now - $0, 0), 1.0 / 15) } ?? 1.0 / 60
    lastTimestamp = now
    applyFrameRate(visible: true)
    let critical = ProcessInfo.processInfo.thermalState == .critical
    applyAudioTargets()
    if critical { motion.settle() }
    let clock = animated && !critical
    if clock { time += dt * speed }
    let moving = critical ? false : motion.advance(dt)
    let audioActive = !critical && audioMode == "playback" && EffectAudioHub.shared.isPlaying(for: audioSubscriberId)
    audioOnly = audioActive && !clock
    let result = render()
    if result == .unavailable || (result == .drawn && !clock && !moving && !audioActive) {
      link.isPaused = true
      lastTimestamp = nil
    }
  }

  private var throttled: Bool {
    ProcessInfo.processInfo.isLowPowerModeEnabled || ProcessInfo.processInfo.thermalState == .serious
  }

  private func applyFrameRate(visible: Bool) {
    guard let link else { return }
    let range: CAFrameRateRange
    if !visible {
      range = CAFrameRateRange(minimum: 4, maximum: 8, preferred: 8)
    } else if throttled || audioOnly {
      range = CAFrameRateRange(minimum: 15, maximum: 30, preferred: 30)
    } else {
      // Effects are soft and slow; 60 Hz keeps ProMotion screens from drawing them at 120.
      range = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    }
    if link.preferredFrameRateRange != range { link.preferredFrameRateRange = range }
  }

  private var isOnScreen: Bool {
    guard let window, !background, bounds.width > 0, bounds.height > 0 else { return false }
    var visible = window.bounds.intersection(convert(bounds, to: window))
    var view: UIView? = self
    while let current = view, !visible.isEmpty {
      if current.isHidden || current.alpha < 0.01 { return false }
      if current.clipsToBounds {
        visible = visible.intersection(current.convert(current.bounds, to: window))
      }
      view = current.superview
    }
    return !visible.isEmpty
  }

  private func render() -> RenderResult {
    let gpu = EffectGPU.shared
    guard let function = EffectShaders.function(for: effect), let queue = gpu.queue else { return .unavailable }
    guard let pipeline = gpu.pipeline(for: function) else {
      return gpu.finished ? .unavailable : .pending
    }
    let scale = min(window?.screen.scale ?? 2, 2)
    let size = CGSize(width: (bounds.width * scale).rounded(), height: (bounds.height * scale).rounded())
    guard size.width >= 1, size.height >= 1 else { return .unavailable }
    if metalLayer.drawableSize != size {
      metalLayer.contentsScale = scale
      metalLayer.drawableSize = size
    }
    guard let drawable = metalLayer.nextDrawable(), let buffer = queue.makeCommandBuffer() else { return .pending }
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = drawable.texture
    pass.colorAttachments[0].loadAction = .clear
    pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
    pass.colorAttachments[0].storeAction = .store
    guard let encoder = buffer.makeRenderCommandEncoder(descriptor: pass) else { return .pending }
    var uniforms = packUniforms(size: size, scale: Float(scale))
    encoder.setRenderPipelineState(pipeline)
    encoder.setFragmentBytes(&uniforms, length: uniforms.count * MemoryLayout<Float>.stride, index: 0)
    encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    encoder.endEncoding()
    #if DEBUG
    buffer.addCompletedHandler { [weak self] done in
      let milliseconds = (done.gpuEndTime - done.gpuStartTime) * 1000
      DispatchQueue.main.async { self?.record(milliseconds) }
    }
    #endif
    buffer.present(drawable)
    buffer.commit()
    return .drawn
  }

  /// The 36-float uniform block; the order matches `EffectShaders`.
  private func packUniforms(size: CGSize, scale: Float) -> [Float] {
    var values = colors
    values += [
      Float(size.width), Float(size.height), Float(time.truncatingRemainder(dividingBy: 3600)), scale,
      Float(strength), Float(extent), Float(shapeRadius) * scale, Float(lineWidth) * scale,
      Float(inset) * scale, Float(motion.level), Float(motion.easedStage), Float(count),
      Float(motion.head), Float(motion.tail), dark ? 1 : 0, effectiveUserInterfaceLayoutDirection == .rightToLeft ? 1 : 0,
      Float(motion.band0), Float(motion.band1), Float(motion.band2), Float(motion.band3),
    ]
    return values
  }

  private func observe() {
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) {
      [weak self] _ in
      self?.background = true
      self?.syncAudio()
      self?.link?.isPaused = true
      self?.lastTimestamp = nil
    })
    observers.append(center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) {
      [weak self] _ in
      self?.background = false
      self?.syncAudio()
      self?.requestFrame()
    })
    for name in [Notification.Name.NSProcessInfoPowerStateDidChange, ProcessInfo.thermalStateDidChangeNotification] {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        self?.requestFrame()
      })
    }
  }

  #if DEBUG
  private func record(_ milliseconds: Double) {
    frames += 1
    if milliseconds > 0 {
      gpuMilliseconds += milliseconds
      gpuSamples += 1
    }
  }

  /// Read by the example app's harness probe through key-value coding.
  @objc var effectDiagnostics: NSDictionary {
    [
      "effect": effect,
      "running": link.map { !$0.isPaused } ?? false,
      "animated": animated,
      "frames": frames,
      "gpuMilliseconds": gpuSamples > 0 ? gpuMilliseconds / Double(gpuSamples) : 0,
      "level": motion.level,
      "bands": [motion.band0, motion.band1, motion.band2, motion.band3],
      "stage": motion.easedStage,
      "head": motion.head,
      "time": time,
    ]
  }
  #endif
}

/// Breaks the display link's strong reference to its target.
private final class DisplayLinkProxy: NSObject {
  weak var canvas: EffectCanvasView?

  init(_ canvas: EffectCanvasView) {
    self.canvas = canvas
  }

  @objc func tick(_ link: CADisplayLink) {
    guard let canvas else {
      link.invalidate()
      return
    }
    canvas.tick(link)
  }
}
