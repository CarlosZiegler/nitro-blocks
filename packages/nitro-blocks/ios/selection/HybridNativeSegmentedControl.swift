internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class SegmentedControlView: UISegmentedControl {
  var updateTypography: (() -> Void)?

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if traitCollection.preferredContentSizeCategory != previousTraitCollection?.preferredContentSizeCategory {
      updateTypography?()
    }
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(intrinsicContentSize)
  }
}

final class HybridNativeSegmentedControl: HybridNativeSegmentedControlSpec {
  typealias AllowedChildrenType = Never

  let view = SegmentedControlView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var disabled = false { didSet { view.isEnabled = !disabled } }
  var segments: [NativeSegment] = [] {
    didSet {
      guard segments != oldValue else { return }
      rebuild()
    }
  }
  var textColor: Double = 255 { didSet { updateTitleStyle() } }
  var selectedColor: Double = 0xffffffff {
    didSet { view.selectedSegmentTintColor = UIColor(rgba: UInt32(selectedColor)) }
  }
  var fontSize: Double = 15 { didSet { updateTitleStyle() } }
  var fontAsset: String? { didSet { if oldValue != fontAsset { updateTitleStyle() } } }
  var fontWeight: String? { didSet { if oldValue != fontWeight { updateTitleStyle() } } }
  var onSelect: (any Callback<String, Void>)?
  private var selection: String?

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.updateTypography = { [weak self] in self?.updateTitleStyle() }
    view.accessibilityContainerType = .semanticGroup
    view.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      _ = self.select(self.view.selectedSegmentIndex)
    }, for: .valueChanged)
  }

  func setValue(value: String?) {
    selection = value
    let index = segments.firstIndex { $0.key == value } ?? UISegmentedControl.noSegment
    if view.selectedSegmentIndex != index { view.selectedSegmentIndex = index }
  }

  private func select(_ index: Int) -> Bool {
    guard !disabled, segments.indices.contains(index), !segments[index].disabled, let onSelect else {
      return false
    }
    do {
      try onSelect.callSync(segments[index].key)
      return true
    } catch {
      UIErrorHandler.report(error)
      return false
    }
  }

  private func rebuild() {
    view.removeAllSegments()
    for (index, segment) in segments.enumerated() {
      if let symbol = segment.iosSymbol, let symbolImage = UIImage(systemName: symbol) {
        var image = symbolImage.withRenderingMode(.alwaysTemplate)
        if let size = segment.iconSize {
          image = image.applyingSymbolConfiguration(UIImage.SymbolConfiguration(pointSize: size)) ?? image
        }
        if let color = segment.iconColor {
          let tint = UIColor(rgba: UInt32(color))
          image = image.withTintColor(segment.disabled ? tint.withAlphaComponent(tint.cgColor.alpha * 0.45) : tint,
                                      renderingMode: .alwaysOriginal)
        }
        image.accessibilityLabel = segment.label
        view.insertSegment(with: image, at: index, animated: false)
      } else {
        view.insertSegment(withTitle: segment.label, at: index, animated: false)
      }
      view.setEnabled(!segment.disabled, forSegmentAt: index)
    }
    setValue(value: selection)
    NLMarkDirty(layoutNode.ref)
  }

  private func updateTitleStyle() {
    let font = ThemeFont.scaled(size: fontSize, asset: fontAsset, weight: fontWeight, traits: view.traitCollection)
    let color = UIColor(rgba: UInt32(textColor))
    let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
    view.setTitleTextAttributes(attributes, for: .normal)
    view.setTitleTextAttributes(attributes, for: .selected)
    let muted: [NSAttributedString.Key: Any] = [
      .font: font, .foregroundColor: color.withAlphaComponent(color.cgColor.alpha * 0.45),
    ]
    view.setTitleTextAttributes(muted, for: .disabled)
    view.setTitleTextAttributes(muted, for: [.selected, .disabled])
    NLMarkDirty(layoutNode.ref)
  }
}
