internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class SliderControl: UISlider {
  var start: (() -> Void)?
  var end: ((Bool) -> Void)?
  var adjust: ((Bool) -> Void)?

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(intrinsicContentSize, minimumWidth: 160)
  }

  override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
    guard isEnabled else { return false }
    start?()
    let tracks = super.beginTracking(touch, with: event)
    if !tracks { end?(false) }
    return tracks
  }

  override func endTracking(_ touch: UITouch?, with event: UIEvent?) {
    super.endTracking(touch, with: event)
    end?(true)
  }

  override func cancelTracking(with event: UIEvent?) {
    super.cancelTracking(with: event)
    end?(false)
  }

  override func accessibilityIncrement() {
    if isEnabled { adjust?(true) }
  }

  override func accessibilityDecrement() {
    if isEnabled { adjust?(false) }
  }
}

final class HybridNativeSlider: HybridNativeSliderSpec {
  typealias AllowedChildrenType = Never

  let view = SliderControl()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var disabled = false { didSet { view.isEnabled = !disabled } }
  var activeColor: Double = 255 {
    didSet { view.minimumTrackTintColor = UIColor(rgba: UInt32(activeColor)) }
  }
  var inactiveColor: Double = 0x888888ff {
    didSet { view.maximumTrackTintColor = UIColor(rgba: UInt32(inactiveColor)) }
  }
  var thumbColor: Double? {
    didSet { view.thumbTintColor = thumbColor.map { UIColor(rgba: UInt32($0)) } }
  }
  var onStart: (any Callback<(), Void>)?
  var onChange: (any Callback<(Double, Bool), Void>)?
  var onEnd: (any Callback<Bool, Void>)?
  var onAdjust: (any Callback<Bool, Void>)?

  private var dragging = false

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.isContinuous = true
    view.start = { [weak self] in
      guard let self else { return }
      self.dragging = true
      do { try self.onStart?.callSync() } catch { UIErrorHandler.report(error) }
    }
    view.end = { [weak self] completed in
      guard let self else { return }
      self.dragging = false
      do { try self.onEnd?.callSync(completed) } catch { UIErrorHandler.report(error) }
    }
    view.adjust = { [weak self] increment in
      do { try self?.onAdjust?.callSync(increment) } catch { UIErrorHandler.report(error) }
    }
    view.addAction(UIAction { [weak self] _ in
      guard let self, !self.disabled else { return }
      do {
        try self.onChange?.callSync((Double(self.view.value), self.dragging))
      } catch {
        UIErrorHandler.report(error)
      }
    }, for: .valueChanged)
  }

  func setValue(position: Double, description: String) {
    let value = Float(position)
    if !dragging && view.value != value { view.setValue(value, animated: false) }
    view.accessibilityValue = description
  }
}
