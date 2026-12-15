internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class SwitchHostView: UIView {
  let control = UISwitch()

  override init(frame: CGRect) {
    super.init(frame: frame)
    addSubview(control)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(control.intrinsicContentSize)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    control.sizeToFit()
    control.center = CGPoint(x: bounds.midX, y: bounds.midY)
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard let hit = super.hitTest(point, with: event) else { return nil }
    return hit === self && control.isEnabled ? control : hit
  }
}

final class HybridNativeSwitch: HybridNativeSwitchSpec {
  typealias AllowedChildrenType = Never

  let view = SwitchHostView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.control.accessibilityLabel = label } }
  var hint: String? { didSet { view.control.accessibilityHint = hint } }
  var disabled = false { didSet { view.control.isEnabled = !disabled } }
  var activeColor: Double? {
    didSet { view.control.onTintColor = activeColor.map { UIColor(rgba: UInt32($0)) } }
  }
  // Shared with the Android Nitrogen spec (`MaterialSwitch.trackTintList`). UIKit's `UISwitch`
  // has no public API to recolor its off-state track, so JS omits `inactiveColor` on iOS.
  var inactiveColor: Double?
  var thumbColor: Double? {
    didSet { view.control.thumbTintColor = thumbColor.map { UIColor(rgba: UInt32($0)) } }
  }
  /// False when the system or the app reduces motion.
  var animated = true
  var onChange: (any Callback<Bool, Void>)?

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.control.addAction(UIAction { [weak self] _ in
      guard let self, !self.disabled else { return }
      do {
        try self.onChange?.callSync(self.view.control.isOn)
      } catch {
        UIErrorHandler.report(error)
      }
    }, for: .valueChanged)
  }

  func setValue(value: Bool) {
    guard view.control.isOn != value else { return }
    // A visible change, e.g. a tap on the label, slides the thumb; mounting and reduced motion snap.
    view.control.setOn(value, animated: animated && view.window != nil)
  }
}
