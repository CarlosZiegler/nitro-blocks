internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class MoneyLabel: UILabel {
  var compact = false { didSet { if oldValue != compact { render() } } }
  var onSizeChange: (() -> Void)?
  var content: MoneyDisplayContent? { didSet { render() } }

  override init(frame: CGRect) {
    super.init(frame: frame)
    numberOfLines = 1
    minimumScaleFactor = 0.32
    adjustsFontSizeToFitWidth = true
    isAccessibilityElement = true
    accessibilityTraits = .staticText
    if #available(iOS 17, *) {
      registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) { (view: MoneyLabel, _) in
        view.render()
      }
    }
  }

  required init?(coder: NSCoder) { nil }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if #unavailable(iOS 17), previousTraitCollection?.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory {
      render()
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { layer.removeAnimation(forKey: "fintechShake") }
  }

  private func render() {
    guard let content else { return }
    let metrics = UIFontMetrics(forTextStyle: compact ? .callout : .largeTitle)
    let main = metrics.scaledValue(for: compact ? 16 : 54, compatibleWith: traitCollection)
    let font = UIFont.monospacedDigitSystemFont(ofSize: main, weight: compact ? .semibold : .bold)
    let text = NSMutableAttributedString(string: content.text, attributes: [
      .font: font, .foregroundColor: UIColor(rgba: UInt32(content.color)),
    ])
    let start = Int(content.fractionStart)
    let end = Int(content.fractionEnd)
    if start >= 0 && end <= text.length && end > start {
      text.addAttribute(.font, value: UIFont.monospacedDigitSystemFont(ofSize: main * 0.57, weight: .semibold),
                        range: NSRange(location: start, length: end - start))
    }
    attributedText = text
    textAlignment = compact ? .natural : .center
    accessibilityLabel = content.label
    accessibilityValue = content.text
    onSizeChange?()
  }
}

final class HybridNativeMoneyDisplay: HybridNativeMoneyDisplaySpec {
  typealias AllowedChildrenType = Never
  let view = MoneyLabel()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var reducedMotion = false { didSet { if reducedMotion { view.layer.removeAnimation(forKey: "fintechShake") } } }
  var duration = 0.22
  var compact = false { didSet { view.compact = compact } }
  var content: MoneyDisplayContent? {
    didSet {
      view.content = content
      if content?.danger == true && oldValue?.danger == false && !reducedMotion {
        fintechShake(view, duration: duration)
      }
    }
  }

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.onSizeChange = { [weak self] in if let self { NLMarkDirty(self.layoutNode.ref) } }
  }
}
