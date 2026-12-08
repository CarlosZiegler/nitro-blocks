internal import QuartzCore
internal import UIKit

/// A spring that drives one value toward a target on the display's frames. Retargeting keeps the
/// current value and velocity, so an open interrupted by a close reverses without a jump.
final class PresentationSpring {
  private(set) var value: CGFloat = 0
  private var velocity: CGFloat = 0
  private var target: CGFloat = 0
  private var stiffness: CGFloat = 1
  private var damping: CGFloat = 1
  private var link: CADisplayLink?
  private var lastTimestamp: CFTimeInterval?
  private var arrived: (() -> Void)?
  var onChange: ((CGFloat) -> Void)?

  var isRunning: Bool { link != nil }

  /// Animate to `target` with a perceptual `duration` (seconds) and damping ratio. `arrived` runs
  /// once the spring settles there, and not at all when another call retargets it first.
  func animate(to target: CGFloat, duration: Double, dampingRatio: Double, arrived: (() -> Void)? = nil) {
    self.target = target
    self.arrived = arrived
    let omega = 2 * CGFloat.pi / CGFloat(max(duration, 0.01))
    stiffness = omega * omega
    damping = 2 * CGFloat(min(max(dampingRatio, 0.05), 2)) * omega
    if link == nil {
      lastTimestamp = nil
      let link = CADisplayLink(target: WeakTarget(self), selector: #selector(WeakTarget.step(_:)))
      link.add(to: .main, forMode: .common)
      self.link = link
    }
  }

  /// Jump to `target` and run `arrived` now.
  func set(_ target: CGFloat, arrived: (() -> Void)? = nil) {
    stop()
    self.target = target
    value = target
    velocity = 0
    onChange?(value)
    arrived?()
  }

  func stop() {
    link?.invalidate()
    link = nil
    arrived = nil
  }

  deinit { link?.invalidate() }

  fileprivate func step(_ link: CADisplayLink) {
    let now = link.targetTimestamp
    let elapsed = min(max(now - (lastTimestamp ?? link.timestamp), 0), 1.0 / 20)
    lastTimestamp = now
    // Fixed substeps keep the integration stable on 120 Hz and 60 Hz displays alike.
    var remaining = CGFloat(elapsed)
    let substep: CGFloat = 1.0 / 480
    while remaining > 0 {
      let dt = min(substep, remaining)
      let force = -stiffness * (value - target) - damping * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    if abs(value - target) < 0.0005, abs(velocity) < 0.005 {
      value = target
      velocity = 0
      let done = arrived
      stop()
      onChange?(value)
      done?()
      return
    }
    onChange?(value)
  }

  private final class WeakTarget: NSObject {
    weak var owner: PresentationSpring?
    init(_ owner: PresentationSpring) { self.owner = owner }
    @objc func step(_ link: CADisplayLink) {
      guard let owner else { link.invalidate(); return }
      owner.step(link)
    }
  }
}

/// The overlay a kit presentation draws behind its content: a dim color, a blur with an optional
/// tint, or nothing. It never moves; the presentation sets `progress` from 0 (hidden) to 1.
/// VoiceOver skips it. The presentation's escape action stays the way out.
final class PresentationScrim: UIView {
  private let tint = UIView()
  private let blur = UIVisualEffectView(effect: nil)
  private var blurAnimator: UIViewPropertyAnimator?
  private var blurStyle: UIBlurEffect.Style?
  private var style: ScrimStyle = .dim
  private var intensity: CGFloat = 1
  var onPress: (() -> Void)?

  var progress: CGFloat = 0 {
    didSet { render() }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false
    accessibilityElementsHidden = true
    for layer in [blur, tint] {
      layer.frame = bounds
      layer.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      layer.isUserInteractionEnabled = false
      addSubview(layer)
    }
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(pressed)))
    render()
  }

  required init?(coder: NSCoder) { nil }

  deinit { blurAnimator?.stopAnimation(true) }

  func configure(style: ScrimStyle, color: UIColor, material: ScrimMaterial, intensity: CGFloat) {
    self.style = style
    self.intensity = min(max(intensity, 0), 1)
    tint.backgroundColor = style == .none ? .clear : color
    let wanted: UIBlurEffect.Style? = style == .blur ? material.blurStyle : nil
    if wanted != blurStyle {
      blurStyle = wanted
      blurAnimator?.stopAnimation(true)
      blurAnimator = nil
      blur.effect = nil
      if let wanted {
        // A paused animator from no effect to the material renders any intensity in between.
        let animator = UIViewPropertyAnimator(duration: 1, curve: .linear) { [blur] in
          blur.effect = UIBlurEffect(style: wanted)
        }
        animator.pausesOnCompletion = true
        blurAnimator = animator
      }
    }
    render()
  }

  private func render() {
    let shown = min(max(progress, 0), 1)
    tint.alpha = shown
    blur.isHidden = blurAnimator == nil
    blurAnimator?.fractionComplete = shown * intensity
  }

  @objc private func pressed() { onPress?() }
}

private extension ScrimMaterial {
  var blurStyle: UIBlurEffect.Style {
    switch self {
    case .ultrathin: .systemUltraThinMaterial
    case .thin: .systemThinMaterial
    case .regular: .systemMaterial
    case .thick: .systemThickMaterial
    }
  }
}
