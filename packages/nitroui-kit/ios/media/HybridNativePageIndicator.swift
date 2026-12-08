internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativePageIndicator: HybridNativePageIndicatorSpec {
  typealias AllowedChildrenType = Never

  private let indicator = PageIndicatorView(frame: .zero)
  var view: UIView { indicator }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var count: Double = 0 { didSet { indicator.count = max(Int(count), 0) } }
  var progress: Double = 0
  var linkId = "" { didSet { indicator.linkId = linkId } }
  var loops = false { didSet { indicator.loops = loops } }
  var kind: PageIndicatorKind = .stretch { didSet { indicator.kind = kind == .stretch ? .stretch : .dots } }
  var dotSize: Double = 8 { didSet { indicator.dotSize = CGFloat(dotSize) } }
  var activeLength: Double = 22 { didSet { indicator.activeLength = CGFloat(activeLength) } }
  var spacing: Double = 8 { didSet { indicator.spacing = CGFloat(spacing) } }
  var activeColor: Double = 0 { didSet { indicator.activeColor = UIColor(rgba: UInt32(truncatingIfNeeded: Int64(activeColor))) } }
  var inactiveColor: Double = 0 { didSet { indicator.inactiveColor = UIColor(rgba: UInt32(truncatingIfNeeded: Int64(inactiveColor))) } }
  var maxVisible: Double = 7 { didSet { indicator.maxVisible = max(Int(maxVisible), 1) } }
  var direction: StripDirection = .auto {
    didSet {
      switch direction {
      case .auto: indicator.forcedDirection = nil
      case .ltr: indicator.forcedDirection = .leftToRight
      case .rtl: indicator.forcedDirection = .rightToLeft
      }
      indicator.setNeedsLayout()
    }
  }
  var reducedMotion = false { didSet { indicator.reducedMotion = reducedMotion } }
  var springDuration: Double = 0.3 { didSet { indicator.springDuration = springDuration } }
  var springDamping: Double = 0.86 { didSet { indicator.springDamping = springDamping } }
  var interactive = true { didSet { indicator.interactive = interactive } }
  var accessibilityText = "" { didSet { indicator.label = accessibilityText } }
  var accessibilityValues: [String] = [] { didSet { indicator.values = accessibilityValues } }
  var onSelect: (any Callback<(Double, PageIndicatorSelectReason), Void>)? {
    didSet {
      guard let callback = onSelect else {
        indicator.onSelect = nil
        return
      }
      indicator.onSelect = { index, reason in
        do { try callback.callSync((Double(index), reason)) } catch { UIErrorHandler.report(error) }
      }
    }
  }

  /// The target applies after the other props, so a count change and a new page land together.
  func afterUpdate() {
    indicator.target = CGFloat(progress)
  }
}
