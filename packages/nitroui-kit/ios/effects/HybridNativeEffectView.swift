internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Holds the effect canvas and any children. A fill effect (`liquidMetal`, `voiceGlow`) draws below the
/// children; every other effect draws above them. Touches pass through to the children or to
/// whatever lies below, so an overlay never blocks the content it decorates.
final class EffectHostView: UIView {
  let canvas = EffectCanvasView(frame: .zero)
  /// Blurs the children under the Generation mosaic until the reveal ends.
  private var blur: UIVisualEffectView?
  private var revealed = false

  var fillsBelowChildren = false {
    didSet { if fillsBelowChildren != oldValue { arrange() } }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    addSubview(canvas)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("EffectHostView is created in code.")
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    if subview !== canvas && subview !== blur { arrange() }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    canvas.frame = bounds
    blur?.frame = bounds
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let hit = super.hitTest(point, with: event)
    return hit === self || hit === canvas || hit === blur ? nil : hit
  }

  private func arrange() {
    if fillsBelowChildren {
      sendSubviewToBack(canvas)
    } else {
      if let blur { bringSubviewToFront(blur) }
      bringSubviewToFront(canvas)
    }
  }

  /// Generation only: a blur over the children that clears as the mosaic dissolves.
  func updateBlur(enabled: Bool, revealed next: Bool, duration: Double) {
    guard enabled else {
      blur?.removeFromSuperview()
      blur = nil
      return
    }
    if blur == nil {
      let view = UIVisualEffectView(effect: next ? nil : UIBlurEffect(style: .systemThinMaterial))
      view.isUserInteractionEnabled = false
      view.frame = bounds
      addSubview(view)
      blur = view
      revealed = next
      arrange()
      return
    }
    guard next != revealed, let blur else { return }
    revealed = next
    if next {
      UIView.animate(withDuration: max(duration, 0), delay: 0, options: [.curveEaseInOut, .beginFromCurrentState]) {
        blur.effect = nil
      }
    } else {
      blur.layer.removeAllAnimations()
      blur.effect = UIBlurEffect(style: .systemThinMaterial)
    }
  }
}

final class HybridNativeEffectView: HybridNativeEffectViewSpec {
  typealias AllowedChildrenType = any View

  let view = EffectHostView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var effect = ""
  var colors: [Double] = []
  var animated = true
  var stage: Double = 0
  var transition: Double = 0.4
  var speed: Double = 1
  var strength: Double = 1
  var extent: Double = 0
  var shapeRadius: Double = 0
  var lineWidth: Double = 1
  var inset: Double = 0
  var level: Double = 0
  var bands: [Double] = []
  var audioMode = "manual"
  var audioSource = ""
  var audioPlaying = false
  var audioLoop = false
  var audioChannel = ""
  var onAudioState: (any Callback<String, Void>)? {
    didSet {
      guard let callback = onAudioState else {
        view.canvas.onAudioState = nil
        return
      }
      // Phases can change inside a prop update; tell JavaScript after that update returns.
      view.canvas.onAudioState = { state in
        DispatchQueue.main.async {
          do {
            try callback.callSync(state)
          } catch {
            UIErrorHandler.report(error)
          }
        }
      }
    }
  }
  var attack: Double = 0.08
  var release: Double = 0.3
  var count: Double = 1
  var index: Double = 0
  var dark = false

  func setFrame(frame: Frame) throws {
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
    view.setNeedsLayout()
  }

  func afterUpdate() {
    let canvas = view.canvas
    canvas.effect = effect
    canvas.colors = Self.unpack(colors)
    canvas.animated = animated
    canvas.speed = speed
    canvas.strength = min(max(strength, 0), 1)
    canvas.extent = extent
    canvas.shapeRadius = shapeRadius
    canvas.lineWidth = lineWidth
    canvas.inset = inset
    canvas.count = count
    canvas.dark = dark
    canvas.manualLevel = min(max(level, 0), 1)
    canvas.manualBands = bands
    canvas.audioMode = audioMode
    canvas.audioSource = audioSource
    canvas.audioPlaying = audioPlaying
    canvas.audioLoop = audioLoop
    canvas.audioChannel = audioChannel
    canvas.motion.attack = max(attack, 0)
    canvas.motion.release = max(release, 0)
    canvas.motion.stageTarget = stage
    canvas.motion.transition = max(transition, 0)
    canvas.motion.indexTarget = index
    view.fillsBelowChildren = effect == "liquidMetal" || effect == "voiceGlow"
    view.updateBlur(enabled: effect == "generation", revealed: stage >= 1, duration: transition)
    canvas.commit()
  }

  /// Unpacks RGBA colors, treating invalid bridge values as transparent.
  static func unpack(_ colors: [Double]) -> [Float] {
    guard let last = colors.last else { return Array(repeating: 1, count: 16) }
    return (0..<4).flatMap { index -> [Float] in
      let packed = index < colors.count ? colors[index] : last
      let value = UInt32(truncatingIfNeeded: Int64(exactly: packed) ?? 0)
      return [
        Float((value >> 24) & 0xFF) / 255,
        Float((value >> 16) & 0xFF) / 255,
        Float((value >> 8) & 0xFF) / 255,
        Float(value & 0xFF) / 255,
      ]
    }
  }
}
