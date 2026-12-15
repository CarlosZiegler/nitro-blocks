internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class RadioGroupView: UIView {
  var rows: [(choice: RadioChoice, button: UIButton)] = []
  var horizontal = false
  var refresh: (() -> Void)?
  private let insets = NSDirectionalEdgeInsets(top: 6, leading: 4, bottom: 6, trailing: 4)
  private let spacing: CGFloat = 10

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if traitCollection.preferredContentSizeCategory != previousTraitCollection?.preferredContentSizeCategory {
      refresh?()
    }
  }

  func configureTitle(of button: UIButton, for choice: RadioChoice, selected: Bool) {
    let font = ThemeFont.scaled(
      size: choice.fontSize, asset: choice.fontAsset, weight: choice.fontWeight, traits: traitCollection
    )
    var title = AttributedString(choice.label)
    title.font = font
    title.foregroundColor = UIColor(rgba: UInt32(choice.textColor))
    let symbol = selected ? "largecircle.fill.circle" : "circle"
    let sizing = UIImage.SymbolConfiguration(pointSize: min(font.pointSize + 2, 27), weight: .medium)
    let indicator = UIImage(systemName: symbol, withConfiguration: sizing)?
      .withTintColor(UIColor(rgba: UInt32(choice.indicatorColor)), renderingMode: .alwaysOriginal)
    var configuration = UIButton.Configuration.plain()
    configuration.attributedTitle = title
    configuration.titleLineBreakMode = .byWordWrapping
    configuration.image = indicator
    configuration.imagePadding = spacing
    configuration.contentInsets = insets
    button.configuration = configuration
  }

  private func size(of row: (choice: RadioChoice, button: UIButton), width: CGFloat) -> CGSize {
    guard let configuration = row.button.configuration, let title = configuration.attributedTitle else {
      return CGSize(width: 48, height: row.choice.targetSize)
    }
    let imageSize = configuration.image?.size ?? .zero
    let horizontalInsets = insets.leading + insets.trailing + imageSize.width + spacing
    let label = NSAttributedString(title).boundingRect(
      with: CGSize(width: max(1, width - horizontalInsets), height: .greatestFiniteMagnitude),
      options: [.usesLineFragmentOrigin, .usesFontLeading],
      context: nil
    )
    return CGSize(
      width: max(48, ceil(label.width) + horizontalInsets),
      height: max(row.choice.targetSize, ceil(max(label.height, imageSize.height)) + insets.top + insets.bottom)
    )
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    guard !rows.isEmpty else { return .zero }
    let count = horizontal ? CGFloat(rows.count) : 1
    let naturalWidth = (rows.map { self.size(of: $0, width: .greatestFiniteMagnitude).width }.max() ?? 0) * count
    let width = min(naturalWidth, size.width)
    let heights = rows.map { self.size(of: $0, width: width / count).height }
    return CGSize(width: width, height: horizontal ? heights.max() ?? 0 : heights.reduce(0, +))
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard !rows.isEmpty else { return }
    let rtl = effectiveUserInterfaceLayoutDirection == .rightToLeft
    let width = horizontal ? bounds.width / CGFloat(rows.count) : bounds.width
    var y: CGFloat = 0
    for (index, row) in rows.enumerated() {
      let height = horizontal ? bounds.height : size(of: row, width: width).height
      let column = rtl ? rows.count - index - 1 : index
      row.button.frame = CGRect(x: horizontal ? CGFloat(column) * width : 0, y: y, width: width, height: height)
      if !horizontal { y += height }
    }
  }
}

final class HybridNativeRadioGroup: HybridNativeRadioGroupSpec {
  typealias AllowedChildrenType = Never

  let view = RadioGroupView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var hint: String? { didSet { updateSelection() } }
  var disabled = false { didSet { updateSelection() } }
  var horizontal = false {
    didSet {
      view.horizontal = horizontal
      resize()
    }
  }
  var options: [RadioChoice] = [] {
    didSet {
      guard options != oldValue else { return }
      if options.map(\.key) == oldValue.map(\.key) {
        for index in options.indices { view.rows[index].choice = options[index] }
        updateSelection()
        resize()
      } else {
        rebuild()
      }
    }
  }
  var onSelect: (any Callback<String, Void>)?
  private var selection: String?

  override init() throws {
    try super.init()
    view.accessibilityContainerType = .semanticGroup
    view.refresh = { [weak self] in
      self?.updateSelection()
      self?.resize()
    }
    registerSelectionMeasure(layoutNode, view: view)
  }

  func setValue(value: String?) {
    guard value != selection else { return }
    selection = value
    updateSelection()
  }

  private func rebuild() {
    for subview in view.subviews { subview.removeFromSuperview() }
    view.rows = options.map { choice in
      let button = UIButton(type: .custom)
      button.contentHorizontalAlignment = .leading
      let key = choice.key
      button.addAction(UIAction { [weak self, weak button] _ in
        guard let self, button?.isEnabled == true else { return }
        do {
          try self.onSelect?.callSync(key)
        } catch {
          UIErrorHandler.report(error)
        }
      }, for: .primaryActionTriggered)
      view.addSubview(button)
      return (choice, button)
    }
    updateSelection()
    resize()
  }

  private func updateSelection() {
    for (choice, button) in view.rows {
      let selected = choice.key == selection
      let enabled = !disabled && !choice.disabled
      view.configureTitle(of: button, for: choice, selected: selected)
      button.accessibilityLabel = choice.label
      button.accessibilityHint = hint
      button.isEnabled = enabled
      button.alpha = (choice.opacity ?? 1) * (enabled ? 1 : 0.45)
      button.backgroundColor = choice.background.map { UIColor(rgba: UInt32($0)) }
      button.layer.borderColor = choice.borderColor.map { UIColor(rgba: UInt32($0)).cgColor }
      button.layer.borderWidth = choice.borderWidth ?? (choice.borderColor == nil ? 0 : 1)
      button.layer.cornerRadius = choice.cornerRadius ?? 0
      button.accessibilityTraits = [.button]
      if selected { button.accessibilityTraits.insert(.selected) }
      if !enabled { button.accessibilityTraits.insert(.notEnabled) }
    }
  }

  private func resize() {
    view.setNeedsLayout()
    NLMarkDirty(layoutNode.ref)
  }
}
