internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class StepperHostView: UIView {
  let control = UIStepper()
  var adjust: ((Bool) -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    control.isAccessibilityElement = false
    control.accessibilityElementsHidden = true
    addSubview(control)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let intrinsic = control.intrinsicContentSize
    return selectionTapSize(intrinsic, minimumWidth: max(94, intrinsic.width))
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

  override func accessibilityIncrement() {
    guard control.isEnabled else { return }
    adjust?(true)
  }

  override func accessibilityDecrement() {
    guard control.isEnabled else { return }
    adjust?(false)
  }
}

final class HybridNativeStepper: HybridNativeStepperSpec {
  typealias AllowedChildrenType = Never

  let view = StepperHostView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var hint: String? { didSet { view.accessibilityHint = hint } }
  var disabled = false {
    didSet {
      view.control.isEnabled = !disabled
      updateTraits()
    }
  }
  var minimumValue: Double = 0 { didSet { syncPivot() } }
  var maximumValue: Double = 100 { didSet { syncPivot() } }
  var stepValue: Double = 1 { didSet { syncPivot() } }
  var wraps = false { didSet { syncPivot() } }
  var tintColor: Double? {
    didSet {
      view.control.tintColor = tintColor.map { UIColor(rgba: UInt32($0)) }
    }
  }
  var onChange: (any Callback<Bool, Void>)?
  var onAdjust: (any Callback<Bool, Void>)?

  private var currentValue: Double = 0
  private var writing = false

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    updateTraits()
    syncPivot()
    view.adjust = { [weak self] increment in
      guard let self, !self.disabled else { return }
      do {
        try self.onAdjust?.callSync(increment)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    view.control.addAction(UIAction { [weak self] _ in
      guard let self, !self.writing, !self.disabled else { return }
      let delta = self.view.control.value
      guard delta != 0 else { return }
      let increment = delta > 0
      self.writing = true
      self.view.control.value = 0
      self.writing = false
      do {
        try self.onChange?.callSync(increment)
      } catch {
        UIErrorHandler.report(error)
      }
    }, for: .valueChanged)
  }

  func setValue(value: Double, description: String) {
    currentValue = value
    view.accessibilityValue = description
    syncPivot()
  }

  /// Keep UIStepper centered at 0 within [-1, 1] so touch reports only direction (`+` vs `-`),
  /// letting the SDK model own uneven-range wrapping while preserving native button enabled states.
  private func syncPivot() {
    let safeMin = minimumValue.isFinite ? minimumValue : 0
    let safeMax = maximumValue.isFinite && maximumValue > safeMin ? maximumValue : safeMin + 1
    let clamped = min(max(currentValue, safeMin), safeMax)
    let pivotMin: Double = (wraps || clamped > safeMin) ? -1 : 0
    let pivotMax: Double = (wraps || clamped < safeMax) ? 1 : 0
    writing = true
    if pivotMin < view.control.minimumValue { view.control.minimumValue = pivotMin }
    if pivotMax > view.control.maximumValue { view.control.maximumValue = pivotMax }
    view.control.minimumValue = pivotMin
    view.control.maximumValue = pivotMax
    view.control.stepValue = 1
    view.control.wraps = false
    view.control.value = 0
    writing = false
  }

  private func updateTraits() {
    var traits: UIAccessibilityTraits = [.adjustable]
    if disabled { traits.insert(.notEnabled) }
    view.accessibilityTraits = traits
  }
}
