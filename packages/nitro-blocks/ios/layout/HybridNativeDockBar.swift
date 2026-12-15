internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Watches a sibling scroll view and reports when its content bottom passes this bar's top.
/// Observation stays on the UI thread. The scroll view's content inset is left alone.
final class DockBarView: UIView {
  var onChange: ((Bool) -> Void)? {
    didSet { report(force: true) }
  }

  private weak var scrollView: UIScrollView?
  private var observations: [NSKeyValueObservation] = []
  private var last: Bool?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("DockBarView is created in code.")
  }

  deinit {
    observations.forEach { $0.invalidate() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      detach()
    } else {
      attachIfNeeded()
      report(force: false)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attachIfNeeded()
    report(force: false)
  }

  private func attachIfNeeded() {
    if let scrollView, let parent = superview, scrollView.isDescendant(of: parent), !scrollView.isDescendant(of: self) {
      return
    }
    detach()
    guard let scroll = findScroll() else { return }
    scrollView = scroll
    observations = [
      scroll.observe(\.contentOffset) { [weak self] _, _ in self?.report(force: false) },
      scroll.observe(\.contentSize) { [weak self] _, _ in self?.report(force: false) },
      scroll.observe(\.bounds) { [weak self] _, _ in self?.report(force: false) },
    ]
    report(force: false)
  }

  private func detach() {
    observations.forEach { $0.invalidate() }
    observations = []
    scrollView = nil
    last = nil
  }

  /// A sibling scroll view, or the first scroll view one level under a sibling. Never this bar.
  private func findScroll() -> UIScrollView? {
    guard let parent = superview else { return nil }
    for sibling in parent.subviews where sibling !== self {
      if let scroll = sibling as? UIScrollView { return scroll }
      if let nested = firstScroll(in: sibling) { return nested }
    }
    return nil
  }

  private func firstScroll(in root: UIView) -> UIScrollView? {
    for subview in root.subviews {
      if let scroll = subview as? UIScrollView { return scroll }
      if let nested = firstScroll(in: subview) { return nested }
    }
    return nil
  }

  /// One point of slop matches `contentOccludes`. The callback runs only when the boolean flips.
  /// `convert` already subtracts the content offset, so the content height is passed once.
  private func report(force: Bool) {
    guard let scroll = scrollView, let parent = superview else { return }
    let point = scroll.convert(CGPoint(x: 0, y: scroll.contentSize.height), to: parent)
    let occluded = dockContentOccludes(contentBottomY: point.y, barMinY: frame.minY)
    guard force || last != occluded else { return }
    last = occluded
    onChange?(occluded)
  }
}

final class HybridNativeDockBar: HybridNativeDockBarSpec {
  typealias AllowedChildrenType = any View

  let view = DockBarView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var onOccludedChange: (any Callback<Bool, Void>)? {
    didSet {
      guard let callback = onOccludedChange else {
        view.onChange = nil
        return
      }
      view.onChange = { occluded in
        do {
          try callback.callSync(occluded)
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }
}
