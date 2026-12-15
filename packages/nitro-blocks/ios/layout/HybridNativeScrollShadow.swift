internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Fades the edges of its scroll view with a `CAGradientLayer` mask. Key-value observation of the
/// scroll view's offset, content size and insets drives the mask, so scrolling never reaches
/// JavaScript. Each edge fades in over `fadeSize` points as content starts to hide behind it.
final class ScrollShadowView: UIView {
  var fadeSize: CGFloat = 24 { didSet { updateMask() } }
  var horizontal = false { didSet { updateMask() } }
  var visibility: ScrollShadowVisibility = .auto { didSet { updateMask() } }

  private let gradient = CAGradientLayer()
  private weak var scrollView: UIScrollView?
  private var observations: [NSKeyValueObservation] = []

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false
    // The gradient only feeds the mask's alpha channel; its colors never show.
    gradient.colors = [UIColor.black.cgColor, UIColor.black.cgColor, UIColor.black.cgColor, UIColor.black.cgColor]
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ScrollShadowView is created in code.")
  }

  deinit {
    observations.forEach { $0.invalidate() }
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    if scrollView == nil, let scroll = subview as? UIScrollView { attach(scroll) }
  }

  override func willRemoveSubview(_ subview: UIView) {
    if subview === scrollView { detach() }
    super.willRemoveSubview(subview)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    updateMask()
  }

  private func attach(_ scroll: UIScrollView) {
    scrollView = scroll
    // The container and its scroll view share a frame, so size changes arrive through layoutSubviews.
    observations = [
      scroll.observe(\.contentOffset) { [weak self] _, _ in self?.updateMask() },
      scroll.observe(\.contentSize) { [weak self] _, _ in self?.updateMask() },
      scroll.observe(\.contentInset) { [weak self] _, _ in self?.updateMask() },
    ]
    updateMask()
  }

  private func detach() {
    observations.forEach { $0.invalidate() }
    observations = []
    scrollView = nil
    layer.mask = nil
  }

  /// How strongly each edge fades, from 0 (nothing hidden there) to 1 (a full fade).
  private func edgeStrengths(of scroll: UIScrollView) -> (leading: CGFloat, trailing: CGFloat) {
    switch visibility {
    case .never: return (0, 0)
    case .always: return (1, 1)
    case .auto: break
    }
    let inset = scroll.adjustedContentInset
    let offset: CGFloat
    let overflow: CGFloat
    if horizontal {
      offset = scroll.contentOffset.x + inset.left
      overflow = scroll.contentSize.width + inset.left + inset.right - scroll.bounds.width
    } else {
      offset = scroll.contentOffset.y + inset.top
      overflow = scroll.contentSize.height + inset.top + inset.bottom - scroll.bounds.height
    }
    guard overflow > 0.5 else { return (0, 0) }
    return (ramp(offset), ramp(overflow - offset))
  }

  private func ramp(_ distance: CGFloat) -> CGFloat {
    guard fadeSize > 0 else { return 0 }
    return min(max(distance / fadeSize, 0), 1)
  }

  private func updateMask() {
    guard let scroll = scrollView, fadeSize.isFinite, fadeSize > 0,
          bounds.width > 0, bounds.height > 0 else {
      layer.mask = nil
      return
    }
    let strength = edgeStrengths(of: scroll)
    guard strength.leading > 0 || strength.trailing > 0 else {
      // Nothing to fade: drop the mask so the content renders without an offscreen pass.
      layer.mask = nil
      return
    }
    let length = horizontal ? bounds.width : bounds.height
    let fraction = min(fadeSize / length, 0.5)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradient.frame = bounds
    gradient.startPoint = horizontal ? CGPoint(x: 0, y: 0.5) : CGPoint(x: 0.5, y: 0)
    gradient.endPoint = horizontal ? CGPoint(x: 1, y: 0.5) : CGPoint(x: 0.5, y: 1)
    gradient.locations = [0, NSNumber(value: Double(fraction)), NSNumber(value: Double(1 - fraction)), 1]
    gradient.colors = [
      UIColor(white: 0, alpha: 1 - strength.leading).cgColor,
      UIColor.black.cgColor,
      UIColor.black.cgColor,
      UIColor(white: 0, alpha: 1 - strength.trailing).cgColor,
    ]
    if layer.mask !== gradient { layer.mask = gradient }
    CATransaction.commit()
  }
}

final class HybridNativeScrollShadow: HybridNativeScrollShadowSpec {
  typealias AllowedChildrenType = any View

  let view = ScrollShadowView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var size: Double = 24 {
    didSet { view.fadeSize = CGFloat(max(size, 0)) }
  }
  var orientation: ScrollShadowOrientation = .vertical {
    didSet { view.horizontal = orientation == .horizontal }
  }
  var visibility: ScrollShadowVisibility = .auto {
    didSet { view.visibility = visibility }
  }
}
