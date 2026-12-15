internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The carousel host: a `CarouselStripView` whose children are the mounted item frames.
final class HybridNativeCarousel: HybridNativeCarouselSpec {
  typealias AllowedChildrenType = any View

  private let strip = CarouselStripView(frame: .zero)
  var view: UIView { strip }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var snapOffsets: [Double] = []
  var cycleLength: Double = 0
  var virtualCount: Double = 0
  var contentLength: Double = 0
  var restingIndex: Double = 0 {
    didSet { strip.restingIndex = Int(restingIndex) }
  }
  var direction: StripDirection = .auto {
    didSet {
      switch direction {
      case .auto: strip.forcedDirection = nil
      case .ltr: strip.forcedDirection = .leftToRight
      case .rtl: strip.forcedDirection = .rightToLeft
      }
      strip.setNeedsLayout()
    }
  }
  var effect: CarouselEffectKind = .none {
    didSet {
      switch effect {
      case .none: strip.effect = .none
      case .scale: strip.effect = .scale
      case .parallax: strip.effect = .parallax
      }
    }
  }
  var effectIntensity: Double = 1 { didSet { strip.effectIntensity = CGFloat(effectIntensity) } }
  var snap: CarouselSnapKind = .page { didSet { strip.pageSnap = snap == .page } }
  var autoplayInterval: Double = 0 { didSet { strip.autoplayInterval = autoplayInterval } }
  var reducedMotion = false { didSet { strip.reducedMotion = reducedMotion } }
  var springDuration: Double = 0.45 { didSet { strip.springDuration = springDuration } }
  var springDamping: Double = 1 { didSet { strip.springDamping = springDamping } }
  var scrollEnabled = true { didSet { strip.isScrollEnabled = scrollEnabled } }
  var accessibilityMode: CarouselAccessibilityKind = .adjustable {
    didSet { strip.adjustable = accessibilityMode == .adjustable }
  }
  var accessibilityText = "" { didSet { strip.label = accessibilityText } }
  var accessibilityValues: [String] = [] { didSet { strip.values = accessibilityValues } }
  var accessibilityHintText: String? { didSet { strip.hint = accessibilityHintText } }
  var linkId = "" { didSet { strip.linkId = linkId } }

  var onIndexChange: (any Callback<(Double, CarouselMoveReason), Void>)? {
    didSet {
      guard let callback = onIndexChange else {
        strip.onIndexChange = nil
        return
      }
      strip.onIndexChange = { index, reason in
        do { try callback.callSync((Double(index), reason)) } catch { UIErrorHandler.report(error) }
      }
    }
  }
  var onVisibleRangeChange: (any Callback<(Double, Double), Void>)? {
    didSet {
      guard let callback = onVisibleRangeChange else {
        strip.onVisibleRangeChange = nil
        return
      }
      strip.onVisibleRangeChange = { first, last in
        do { try callback.callSync((Double(first), Double(last))) } catch { UIErrorHandler.report(error) }
      }
    }
  }
  var onViewportChange: (any Callback<(Double, Double), Void>)? {
    didSet {
      guard let callback = onViewportChange else {
        strip.onViewportChange = nil
        return
      }
      strip.onViewportChange = { size in
        do { try callback.callSync((Double(size.width), Double(size.height))) } catch { UIErrorHandler.report(error) }
      }
    }
  }
  var onSettle: (any Callback<(Double), Void>)? {
    didSet {
      guard let callback = onSettle else {
        strip.onSettle = nil
        return
      }
      strip.onSettle = { index in
        do { try callback.callSync(Double(index)) } catch { UIErrorHandler.report(error) }
      }
    }
  }
  var onActivate: (any Callback<(), Void>)? {
    didSet {
      guard let callback = onActivate else {
        strip.onActivate = nil
        return
      }
      strip.onActivate = {
        do { try callback.callSync() } catch { UIErrorHandler.report(error) }
      }
    }
  }

  func scrollToIndex(index: Double, animated: Bool) throws {
    strip.move(to: Int(index), animated: animated, reason: nil)
  }

  func afterUpdate() {
    strip.setGeometry(
      offsets: snapOffsets.map { CGFloat($0) },
      cycle: CGFloat(cycleLength),
      count: Int(virtualCount),
      length: CGFloat(contentLength)
    )
    strip.applyGeometry()
  }

  func appendChild(child: any HybridViewSpec) throws {
    strip.addSubview(child.view)
    strip.addItem(child.view)
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    guard child !== beforeChild else { return }
    strip.insertSubview(child.view, belowSubview: beforeChild.view)
    strip.addItem(child.view)
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    strip.removeItem(child.view)
    child.view.removeFromSuperview()
    child.parentReference = nil
  }
}
