internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The grabber as one adjustable element: swipe up or down moves one detent, double-tap (or a
/// finger's tap) moves up one and from the highest back to the lowest, and two custom actions jump
/// to either end. Its value is the current detent's name.
final class SheetHandleView: UIView, SheetObserver, PressTrackingHost {
  weak var sheet: PersistentSheetView? {
    didSet {
      guard oldValue !== sheet else { return }
      oldValue?.removeObserver(self)
      sheet?.addObserver(self)
      updateAccessibility()
    }
  }
  var detentLabels: [String] = [] {
    didSet { updateAccessibility() }
  }
  var expandLabel = "" {
    didSet { updateAccessibility() }
  }
  var collapseLabel = "" {
    didSet { updateAccessibility() }
  }
  private var shownIndex: Int?
  private var shownCount = 0
  private let tracker = PressTracker()
  var pressOpacity: CGFloat = 1
  var pressReleaseDuration: TimeInterval = 0
  var hitBounds: CGRect { bounds }

  var dimsContent: Bool { false }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    accessibilityTraits = [.button, .adjustable]
    addGestureRecognizer(tracker)
    tracker.onPressedChange = { [weak self] pressed in self?.showPress(pressed) }
    tracker.onPress = { [weak self] in _ = self?.sheet?.cycle(reason: .handle) }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SheetHandleView is created in code.")
  }

  func sheetDidUpdate(_ sheet: PersistentSheetView) {
    // Runs every frame while the sheet moves; the strings change only with the detent.
    guard sheet.index != shownIndex || sheet.heights.count != shownCount else { return }
    updateAccessibility()
  }

  private func updateAccessibility() {
    let index = sheet?.index ?? 0
    let count = sheet?.heights.count ?? 0
    shownIndex = index
    shownCount = count
    accessibilityValue = detentLabels.indices.contains(index) ? detentLabels[index] : nil
    guard count > 1 else {
      accessibilityCustomActions = nil
      return
    }
    var actions: [UIAccessibilityCustomAction] = []
    if index < count - 1 {
      actions.append(UIAccessibilityCustomAction(name: expandLabel) { [weak self] _ in
        self?.jump(to: count - 1) ?? false
      })
    }
    if index > 0 {
      actions.append(UIAccessibilityCustomAction(name: collapseLabel) { [weak self] _ in
        self?.jump(to: 0) ?? false
      })
    }
    accessibilityCustomActions = actions
  }

  private func jump(to target: Int) -> Bool {
    guard let sheet, sheet.dragEnabled, sheet.heights.indices.contains(target), sheet.index != target else {
      return false
    }
    sheet.move(to: target, velocity: 0, reason: .accessibility)
    return true
  }

  private func showPress(_ pressed: Bool) {
    guard let content = subviews.first else { return }
    if pressed {
      guard let sheet, sheet.dragEnabled, sheet.heights.count > 1 else { return }
      content.layer.removeAnimation(forKey: "opacity")
      content.alpha = pressOpacity
    } else {
      UIView.animate(withDuration: pressReleaseDuration, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction, .curveEaseOut]) {
        content.alpha = 1
      }
    }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    tracker.cancelTouches(touches)
    super.touchesCancelled(touches, with: event)
  }

  override func accessibilityIncrement() {
    _ = sheet?.step(by: 1, reason: .accessibility)
  }

  override func accessibilityDecrement() {
    _ = sheet?.step(by: -1, reason: .accessibility)
  }

  override func accessibilityActivate() -> Bool {
    sheet?.cycle(reason: .accessibility) ?? false
  }
}

final class HybridNativeSheetHandle: HybridNativeSheetHandleSpec {
  typealias AllowedChildrenType = any View

  let view = SheetHandleView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var sheet: (any HybridNativePersistentSheetSpec)? {
    didSet { view.sheet = (sheet as? HybridNativePersistentSheet)?.view }
  }
  var label = "" {
    didSet { view.accessibilityLabel = label }
  }
  var detentLabels: [String] = [] {
    didSet { view.detentLabels = detentLabels }
  }
  var expandLabel = "" {
    didSet { view.expandLabel = expandLabel }
  }
  var collapseLabel = "" {
    didSet { view.collapseLabel = collapseLabel }
  }
  var pressOpacity = 1.0 {
    didSet { view.pressOpacity = CGFloat(pressOpacity) }
  }
  var pressReleaseDuration = 0.0 {
    didSet { view.pressReleaseDuration = pressReleaseDuration }
  }
}
