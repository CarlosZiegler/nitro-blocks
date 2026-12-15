internal import NitroLayout
internal import NitroUIRenderer
internal import UIKit

class PresentationTrigger: UIButton {
  var changedWindow: (() -> Void)?
  var sizeChanged: (() -> Void)?
  var contentSizeChanged: (() -> Void)?
  private var baseFontSize: CGFloat = 17
  private var asset: String?
  private var weight: String?
  private var requestedIcon: String?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    changedWindow?()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if let previousTraitCollection, previousTraitCollection.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory {
      updateFont()
      sizeChanged?()
      DispatchQueue.main.async { [weak self] in self?.contentSizeChanged?() }
    }
  }

  func measure(on node: borrowing LayoutNode) {
    let pointer = Unmanaged.passUnretained(self).toOpaque()
    NLSetMeasureCallback(node.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let button = Unmanaged<PresentationTrigger>.fromOpaque(pointer).takeUnretainedValue()
      let size = button.intrinsicContentSize
      let naturalWidth = Float(ceil(max(0, size.width)))
      let naturalHeight = Float(ceil(max(0, size.height)))
      return NLSize(
        width: widthMode == NLMeasureExactly ? width : widthMode == NLMeasureAtMost ? min(width, naturalWidth) : naturalWidth,
        height: heightMode == NLMeasureExactly ? height : heightMode == NLMeasureAtMost ? min(height, naturalHeight) : naturalHeight
      )
    }
  }

  func update(title: String, icon: String?, textColor: Double?, fontSize: Double, fontAsset: String?, fontWeight: String?, dark: Bool, field: Bool = false) {
    let image = icon.flatMap { UIImage(systemName: $0) }
    let metricsChanged = configuration?.title != title || requestedIcon != icon || baseFontSize != fontSize
      || asset != fontAsset || weight != fontWeight
    requestedIcon = icon
    var style = UIButton.Configuration.plain()
    style.title = title
    style.image = image
    style.imagePlacement = .trailing
    style.imagePadding = 12
    style.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16)
    if field { style.titleAlignment = .leading }
    style.baseForegroundColor = textColor.map { UIColor(rgba: UInt32($0)) } ?? .label
    overrideUserInterfaceStyle = dark ? .dark : .light
    configuration = style
    contentHorizontalAlignment = field ? .fill : .center
    baseFontSize = fontSize
    asset = fontAsset
    weight = fontWeight
    updateFont()
    if metricsChanged { sizeChanged?() }
  }

  private func updateFont() {
    guard var configuration, baseFontSize > 0 else { return }
    let font = ThemeFont.scaled(size: baseFontSize, asset: asset, weight: weight, traits: traitCollection)
    configuration.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
      var attributes = incoming
      attributes.font = font
      return attributes
    }
    self.configuration = configuration
    invalidateIntrinsicContentSize()
  }

  func updatePicker(label: String, value: String, hint: String?, disabled: Bool, textColor: Double?, fontSize: Double, fontAsset: String?, fontWeight: String?, dark: Bool, icon: String = "chevron.up.chevron.down") {
    update(title: value, icon: icon, textColor: textColor, fontSize: fontSize, fontAsset: fontAsset, fontWeight: fontWeight, dark: dark, field: true)
    accessibilityLabel = label
    accessibilityValue = value
    accessibilityHint = hint
    isEnabled = !disabled
  }
}
