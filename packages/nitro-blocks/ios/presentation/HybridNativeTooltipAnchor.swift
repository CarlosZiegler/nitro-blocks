internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The container around a control with a tooltip. It watches focus moving in and out of its
/// subtree, which only a view in the focus chain can observe.
final class TooltipAnchorView: UIView {
  var onFocusChange: ((Bool) -> Void)?
  private var containsFocus = false

  override func didUpdateFocus(in context: UIFocusUpdateContext, with coordinator: UIFocusAnimationCoordinator) {
    super.didUpdateFocus(in: context, with: coordinator)
    let inside = context.nextFocusedView?.isDescendant(of: self) ?? false
    guard inside != containsFocus else { return }
    containsFocus = inside
    onFocusChange?(inside)
  }
}

/// Reports the long press, pointer hover and keyboard focus that reveal a tooltip. The long press
/// cancels the touches of the control inside once it fires, so the control does not also activate.
final class HybridNativeTooltipAnchor: HybridNativeTooltipAnchorSpec {
  typealias AllowedChildrenType = any View

  let view = TooltipAnchorView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var longPress = true { didSet { pressRecognizer.isEnabled = longPress } }
  var longPressDuration: Double = 0.5 { didSet { pressRecognizer.minimumPressDuration = longPressDuration } }
  var hover = true { didSet { hoverRecognizer.isEnabled = hover } }
  var focus = true
  var onLongPress: (any Callback<(), Void>)?
  var onLongPressEnd: (any Callback<(), Void>)?
  var onHoverChange: (any Callback<Bool, Void>)?
  var onFocusChange: (any Callback<Bool, Void>)?

  private let pressRecognizer = UILongPressGestureRecognizer()
  private let hoverRecognizer = UIHoverGestureRecognizer()
  private let delegate = SimultaneousDelegate()
  private var hovering = false

  override init() throws {
    try super.init()
    pressRecognizer.minimumPressDuration = longPressDuration
    pressRecognizer.cancelsTouchesInView = true
    pressRecognizer.delaysTouchesBegan = false
    pressRecognizer.delegate = delegate
    pressRecognizer.addTarget(self, action: #selector(pressed(_:)))
    view.addGestureRecognizer(pressRecognizer)
    hoverRecognizer.addTarget(self, action: #selector(hovered(_:)))
    view.addGestureRecognizer(hoverRecognizer)
    view.onFocusChange = { [weak self] focused in
      guard let self, self.focus else { return }
      try? self.onFocusChange?.callSync(focused)
    }
  }

  @objc private func pressed(_ recognizer: UILongPressGestureRecognizer) {
    switch recognizer.state {
    case .began: try? onLongPress?.callSync()
    case .ended, .cancelled, .failed: try? onLongPressEnd?.callSync()
    default: break
    }
  }

  @objc private func hovered(_ recognizer: UIHoverGestureRecognizer) {
    let inside: Bool
    switch recognizer.state {
    case .began, .changed: inside = true
    default: inside = false
    }
    guard inside != hovering else { return }
    hovering = inside
    try? onHoverChange?.callSync(inside)
  }

  /// The long press runs beside the control's own press tracking and any scroll above it.
  private final class SimultaneousDelegate: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizer(
      _ gestureRecognizer: UIGestureRecognizer,
      shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool {
      !(other is UIPanGestureRecognizer)
    }
  }
}
