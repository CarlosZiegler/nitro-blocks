internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Keeps its content at the leading edge of the nearest horizontal scroll view around it. The
/// translation follows the offset through key-value observation, so a table's first column stays
/// put on the UI thread while the other columns scroll. Collection views in between (the rows'
/// own vertical list) are skipped.
final class StickyOffsetView: UIView {
  var enabled = true { didSet { update() } }

  private weak var scrollView: UIScrollView?
  private var observation: NSKeyValueObservation?

  override init(frame: CGRect) {
    super.init(frame: frame)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("StickyOffsetView is created in code.")
  }

  deinit {
    observation?.invalidate()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      observation?.invalidate()
      observation = nil
      scrollView = nil
    } else {
      attach()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if scrollView == nil { attach() }
    update()
  }

  private func attach() {
    var candidate = superview
    while let view = candidate {
      if let scroll = view as? UIScrollView, !(scroll is UICollectionView), !(scroll is UITableView) {
        guard scroll !== scrollView else { return }
        observation?.invalidate()
        scrollView = scroll
        observation = scroll.observe(\.contentOffset) { [weak self] _, _ in self?.update() }
        update()
        return
      }
      candidate = view.superview
    }
  }

  private func update() {
    guard enabled, let scroll = scrollView else {
      if transform != .identity { transform = .identity }
      return
    }
    let inset = scroll.adjustedContentInset
    let minimum = -inset.left
    let maximum = max(minimum, scroll.contentSize.width + inset.right - scroll.bounds.width)
    // Right-to-left content starts at the trailing end of the offset range.
    let rightToLeft = effectiveUserInterfaceLayoutDirection == .rightToLeft
    let rest = rightToLeft ? maximum : minimum
    let offset = min(max(scroll.contentOffset.x, minimum), maximum)
    let shift = offset - rest
    let next = CGAffineTransform(translationX: shift, y: 0)
    guard transform != next else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    transform = next
    CATransaction.commit()
  }
}

final class HybridNativeStickyOffset: HybridNativeStickyOffsetSpec {
  typealias AllowedChildrenType = any View

  let view = StickyOffsetView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var enabled = true {
    didSet { view.enabled = enabled }
  }
}
