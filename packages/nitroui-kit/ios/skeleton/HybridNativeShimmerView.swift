internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A single highlight that sweeps across a placeholder. The animation lives on the layer.
final class ShimmerOverlayView: UIView {
  let gradient = CAGradientLayer()
  var highlight = UIColor.white.withAlphaComponent(0.55)
  var cycleDuration: CFTimeInterval = 1.15 {
    didSet {
      guard cycleDuration != oldValue else { return }
      gradient.removeAnimation(forKey: "shimmer")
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
    gradient.startPoint = CGPoint(x: 0, y: 0.5)
    gradient.endPoint = CGPoint(x: 1, y: 0.5)
    layer.addSublayer(gradient)
    paint()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ShimmerOverlayView is created in code.")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    gradient.frame = bounds
    sync()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    sync()
  }

  func paint() {
    gradient.colors = [
      UIColor.clear.cgColor,
      highlight.cgColor,
      UIColor.clear.cgColor,
    ]
  }

  /// Reduced motion and a finished load both leave the overlay hidden, with no timer.
  func sync() {
    let running = animating && window != nil && bounds.width > 0
    gradient.isHidden = !running
    guard running else {
      gradient.removeAnimation(forKey: "shimmer")
      return
    }
    guard gradient.animation(forKey: "shimmer") == nil else { return }
    let animation = CABasicAnimation(keyPath: "locations")
    animation.fromValue = [-0.6, -0.3, 0.0]
    animation.toValue = [1.0, 1.3, 1.6]
    animation.duration = cycleDuration
    animation.repeatCount = .infinity
    animation.isRemovedOnCompletion = false
    gradient.add(animation, forKey: "shimmer")
  }
}

final class HybridNativeShimmerView: HybridNativeShimmerViewSpec {
  typealias AllowedChildrenType = Never

  let view = ShimmerOverlayView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var animating = false
  var cycleDuration: Double = 1.15 {
    didSet { view.cycleDuration = cycleDuration }
  }
  var highlightColor: Double? {
    didSet {
      view.highlight = highlightColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.white.withAlphaComponent(0.55)
      view.paint()
    }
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
