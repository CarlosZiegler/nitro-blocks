internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Fades its children between opaque and 55% and back. The model opacity stays at 1, so removing
/// the animation (reduced motion, or the view leaving the window) shows the bones at rest.
final class SkeletonPulseView: UIView {
  var cycleDuration: CFTimeInterval = 1.15 {
    didSet {
      guard cycleDuration != oldValue else { return }
      layer.removeAnimation(forKey: "skeletonPulse")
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
    isAccessibilityElement = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SkeletonPulseView is created in code.")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    sync()
  }

  func sync() {
    let running = animating && window != nil
    guard running else {
      layer.removeAnimation(forKey: "skeletonPulse")
      layer.opacity = 1
      return
    }
    guard layer.animation(forKey: "skeletonPulse") == nil else { return }
    let animation = CABasicAnimation(keyPath: "opacity")
    animation.fromValue = 1
    animation.toValue = 0.55
    animation.duration = max(cycleDuration / 2, 0.01)
    animation.autoreverses = true
    animation.repeatCount = .infinity
    animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
    animation.isRemovedOnCompletion = false
    layer.add(animation, forKey: "skeletonPulse")
  }
}

final class HybridNativeSkeletonPulse: HybridNativeSkeletonPulseSpec {
  typealias AllowedChildrenType = any View

  let view = SkeletonPulseView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var animating = false
  var cycleDuration: Double = 1.15

  override init() throws {
    try super.init()
  }

  func afterUpdate() {
    view.cycleDuration = cycleDuration
    view.animating = animating
  }
}
