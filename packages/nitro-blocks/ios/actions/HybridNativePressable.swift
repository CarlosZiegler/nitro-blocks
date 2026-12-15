internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// One accessibility element around arbitrary content. Its touch area grows to `minimumHitSize`
/// without changing its layout, and it keeps touches from reaching responders above it.
final class PressableView: UIView, PressTrackingHost {
  var minimumHitSize: CGFloat = 44
  var activate: (() -> Bool)?
  weak var tracker: PressTracker?

  var hitBounds: CGRect {
    let dx = max(0, (minimumHitSize - bounds.width) / 2)
    let dy = max(0, (minimumHitSize - bounds.height) / 2)
    return bounds.insetBy(dx: -dx, dy: -dy)
  }

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    hitBounds.contains(point)
  }

  override func accessibilityActivate() -> Bool {
    activate?() ?? false
  }

  // The tracker owns the press. An enclosing control must not see the same touch as its own tap.
  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {}
  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {}
  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {}
  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    tracker?.cancelTouches(touches)
  }
}

final class HybridNativePressable: HybridNativePressableSpec {
  typealias AllowedChildrenType = any View

  let view = PressableView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let tracker = PressTracker()

  var label: String?
  var role: String?
  var hint: String?
  var value: String?
  var selected = false
  var disabled = false
  var busy = false
  var busyLabel: String?
  var minimumHitSize: Double = 44 { didSet { view.minimumHitSize = CGFloat(minimumHitSize) } }
  var longPressDuration: Double = 0.5 { didSet { tracker.longPressDuration = longPressDuration } }
  var longPressLabel: String?
  var onPress: (any Callback<Bool, Void>)?
  var onLongPress: (any Callback<Bool, Void>)?
  var onPressedChange: (any Callback<Bool, Void>)?
  private var blocksPress: Bool { disabled || busy }

  override init() throws {
    try super.init()
    view.isAccessibilityElement = true
    view.tracker = tracker
    view.addGestureRecognizer(tracker)
    tracker.onPressedChange = { [weak self] pressed in
      guard let self, let callback = self.onPressedChange else { return }
      do {
        try callback.callSync(pressed)
      } catch {
        UIErrorHandler.report(error)
      }
    }
    tracker.onPress = { [weak self] in
      guard let self, let action = self.onPress else { return }
      _ = self.perform(action, isTouch: true)
    }
    view.activate = { [weak self] in
      guard let self, let action = self.onPress else { return false }
      return self.perform(action, isTouch: false)
    }
  }

  func afterUpdate() {
    tracker.isEnabled = !blocksPress
    tracker.onLongPress = onLongPress.map { action in
      { [weak self] in _ = self?.perform(action, isTouch: true) }
    }
    view.accessibilityLabel = label
    view.accessibilityHint = hint
    view.accessibilityValue = [value, busy ? busyLabel : nil]
      .compactMap { $0 }.joined(separator: ", ").nilIfEmpty

    var traits: UIAccessibilityTraits = role == "link" ? .link : .button
    if selected { traits.insert(.selected) }
    if blocksPress { traits.insert(.notEnabled) }
    view.accessibilityTraits = traits

    if let longPressLabel, let action = onLongPress, !blocksPress {
      view.accessibilityCustomActions = [
        UIAccessibilityCustomAction(name: longPressLabel) { [weak self] _ in
          self?.perform(action, isTouch: false) ?? false
        }
      ]
    } else {
      view.accessibilityCustomActions = nil
    }
  }

  private func perform(_ action: any Callback<Bool, Void>, isTouch: Bool) -> Bool {
    guard !blocksPress, view.window != nil else { return false }
    do {
      try action.callSync(isTouch)
      return true
    } catch {
      UIErrorHandler.report(error)
      return false
    }
  }

  #if DEBUG
  func probeTouch(_ phase: String, at point: CGPoint) -> Bool {
    guard view.window != nil else { return false }
    if phase == "animating-opacity" {
      return view.layer.animation(forKey: "opacity") != nil
    }
    return tracker.probeTouch(phase, at: point)
  }
  #endif
}

private extension String {
  var nilIfEmpty: String? { isEmpty ? nil : self }
}
