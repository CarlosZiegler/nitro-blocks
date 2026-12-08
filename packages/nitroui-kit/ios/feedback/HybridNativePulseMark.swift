internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A halo that breathes on `transform.scale`. The animation is removed, and the scale reset, when
/// `animating` is false or the view leaves the window. Nothing here runs on a JavaScript timer.
final class PulseMarkView: UIView {
  var cycleDuration: CFTimeInterval = 1.15 {
    didSet {
      guard cycleDuration != oldValue else { return }
      layer.removeAnimation(forKey: "pulse")
      sync()
    }
  }
  var animating = false {
    didSet {
      guard animating != oldValue else { return }
      sync()
    }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("PulseMarkView is created in code.")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    sync()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    sync()
  }

  /// One out-and-back takes `cycleDuration`: each half is the animation, and it autoreverses.
  func sync() {
    let running = animating && window != nil && bounds.width > 0 && bounds.height > 0
    guard running else {
      layer.removeAnimation(forKey: "pulse")
      layer.transform = CATransform3DIdentity
      return
    }
    guard layer.animation(forKey: "pulse") == nil else { return }
    let animation = CABasicAnimation(keyPath: "transform.scale")
    animation.fromValue = 1
    animation.toValue = 1.16
    animation.duration = max(cycleDuration / 2, 0.01)
    animation.autoreverses = true
    animation.repeatCount = .infinity
    animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
    animation.isRemovedOnCompletion = false
    layer.add(animation, forKey: "pulse")
  }
}

final class HybridNativePulseMark: HybridNativePulseMarkSpec {
  typealias AllowedChildrenType = Never

  let view = PulseMarkView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var animating = false
  var cycleDuration: Double = 1.15 {
    didSet { view.cycleDuration = cycleDuration }
  }

  override init() throws {
    try super.init()
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { _, width, widthMode, height, heightMode in
      func axis(_ limit: Float, _ mode: NLConstraintMode) -> Float {
        if mode == NLMeasureUndefined || !limit.isFinite { return 0 }
        return limit
      }
      return NLSize(width: axis(width, widthMode), height: axis(height, heightMode))
    }
    afterUpdate()
  }

  func setFrame(frame: Frame) throws {
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
    view.setNeedsLayout()
  }

  func afterUpdate() {
    view.animating = animating
  }
}
