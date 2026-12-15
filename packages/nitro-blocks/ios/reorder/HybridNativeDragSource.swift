internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The touch owner of a draggable handle, row or tile. One `UILongPressGestureRecognizer` covers
/// both cases: with no minimum duration it begins on touch down (a handle), otherwise after the
/// finger rests (a row or a tile). Once it begins it cancels the touches of the content below it
/// and the pan of every scroll view around it, so the list stops scrolling under the finger.
final class DragSourceView: UIView, UIGestureRecognizerDelegate {
  var onDrag: ((DragPhase, CGPoint) -> Void)?
  var pressDuration: Double = -1 { didSet { configure() } }
  var jiggle = false { didSet { updateJiggle() } }

  private let press = UILongPressGestureRecognizer()
  private static let jiggleKey = "kit.reorder.jiggle"

  override init(frame: CGRect) {
    super.init(frame: frame)
    press.addTarget(self, action: #selector(handlePress(_:)))
    press.delegate = self
    press.cancelsTouchesInView = true
    press.allowableMovement = 10
    addGestureRecognizer(press)
    configure()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("DragSourceView is created in code.")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updateJiggle()
  }

  func cancel() {
    guard press.state == .began || press.state == .changed else { return }
    // Toggling a recognizer ends its gesture with `.cancelled`.
    press.isEnabled = false
    configure()
  }

  private func configure() {
    press.isEnabled = pressDuration >= 0
    press.minimumPressDuration = max(pressDuration, 0)
  }

  @objc private func handlePress(_ recognizer: UILongPressGestureRecognizer) {
    let location = recognizer.location(in: nil)
    switch recognizer.state {
    case .began:
      stopEnclosingScrollViews()
      onDrag?(.began, location)
    case .changed:
      onDrag?(.moved, location)
    case .ended:
      onDrag?(.ended, location)
    case .cancelled, .failed:
      onDrag?(.cancelled, location)
    default:
      break
    }
  }

  /// A scroll view that already began panning keeps the touch otherwise; cancel its pan once.
  private func stopEnclosingScrollViews() {
    var ancestor = superview
    while let current = ancestor {
      if let scroll = current as? UIScrollView {
        let pan = scroll.panGestureRecognizer
        if pan.state == .began || pan.state == .changed {
          pan.isEnabled = false
          pan.isEnabled = true
        }
      }
      ancestor = current.superview
    }
  }

  // Leave a quick swipe to the scroll view; a resting finger or a handle belongs to the drag.
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    false
  }

  private func updateJiggle() {
    let active = jiggle && window != nil && !UIAccessibility.isReduceMotionEnabled
    if !active {
      layer.removeAnimation(forKey: Self.jiggleKey)
      return
    }
    guard layer.animation(forKey: Self.jiggleKey) == nil else { return }
    let angle = 1.4 * Double.pi / 180
    let animation = CAKeyframeAnimation(keyPath: "transform.rotation.z")
    animation.values = [-angle, angle, -angle]
    animation.keyTimes = [0, 0.5, 1]
    animation.duration = 0.26
    animation.repeatCount = .infinity
    animation.isRemovedOnCompletion = false
    // Neighbouring tiles start at different points of the cycle, so they do not rock in step.
    animation.timeOffset = Double.random(in: 0..<animation.duration)
    layer.add(animation, forKey: Self.jiggleKey)
  }
}

final class HybridNativeDragSource: HybridNativeDragSourceSpec {
  typealias AllowedChildrenType = any View

  let view = DragSourceView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var pressDuration: Double = -1 {
    didSet { view.pressDuration = pressDuration.isFinite ? pressDuration : -1 }
  }
  var jiggle = false {
    didSet { view.jiggle = jiggle }
  }
  var onDrag: (any Callback<(DragPhase, Double, Double), Void>)? {
    didSet {
      guard let callback = onDrag else {
        view.onDrag = nil
        return
      }
      view.onDrag = { phase, point in
        do {
          try callback.callSync((phase, Double(point.x), Double(point.y)))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  func cancelDrag() throws {
    view.cancel()
  }
}
