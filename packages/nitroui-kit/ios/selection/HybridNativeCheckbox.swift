internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class CheckboxControl: UIButton {
  var activate: (() -> Bool)?

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(intrinsicContentSize)
  }

  override func accessibilityActivate() -> Bool {
    activate?() ?? false
  }
}

final class HybridNativeCheckbox: HybridNativeCheckboxSpec {
  typealias AllowedChildrenType = Never

  let view: UIView
  private let checkbox = CheckboxControl(type: .custom)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { checkbox.accessibilityLabel = label } }
  var hint: String? { didSet { checkbox.accessibilityHint = hint } }
  var disabled = false {
    didSet {
      checkbox.isEnabled = !disabled
      update()
    }
  }
  var activeColor: Double? { didSet { update() } }
  var inactiveColor: Double? { didSet { update() } }
  var symbolSize: Double = 23 {
    didSet {
      update()
      NLMarkDirty(layoutNode.ref)
    }
  }
  var mixedLabel = "" { didSet { update() } }
  var onChange: (any Callback<(), Void>)?
  private var checked = "false"

  override init() throws {
    view = checkbox
    try super.init()
    registerSelectionMeasure(layoutNode, view: checkbox)
    checkbox.isAccessibilityElement = true
    checkbox.activate = { [weak self] in self?.toggle() ?? false }
    checkbox.addAction(UIAction { [weak self] _ in _ = self?.toggle() }, for: .touchUpInside)
    update()
  }

  func setValue(value: String) {
    guard checked != value else { return }
    checked = value
    update()
  }

  private func toggle() -> Bool {
    guard !disabled, let onChange else { return false }
    do {
      try onChange.callSync()
      return true
    } catch {
      UIErrorHandler.report(error)
      return false
    }
  }

  private func update() {
    let symbol = switch checked {
    case "true": "checkmark.square.fill"
    case "mixed": "minus.square.fill"
    default: "square"
    }
    let tint = checked == "false" ? inactiveColor : activeColor
    checkbox.tintColor = tint.map { UIColor(rgba: UInt32($0)) } ?? .label
    let configuration = UIImage.SymbolConfiguration(pointSize: symbolSize, weight: .medium)
    checkbox.setImage(UIImage(systemName: symbol, withConfiguration: configuration), for: .normal)
    var traits: UIAccessibilityTraits = []
    if #available(iOS 17.0, *) {
      traits.insert(.toggleButton)
    } else {
      traits.insert(.button)
      if checked == "true" { traits.insert(.selected) }
    }
    if disabled { traits.insert(.notEnabled) }
    checkbox.accessibilityTraits = traits
    checkbox.accessibilityValue = switch checked {
    case "true": "1"
    case "mixed": mixedLabel.isEmpty ? "2" : mixedLabel
    default: "0"
    }
  }
}
