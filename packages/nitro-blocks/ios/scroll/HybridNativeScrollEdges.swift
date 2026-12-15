internal import Dispatch
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Finds the first `UIScrollView` below it (a NitroUI `List` keeps its collection view one level
/// down) and reports when the offset enters or leaves the zone near either end. Key-value
/// observation reads the position on the UI thread; JavaScript only hears about crossings, and
/// about content growth while the position stays near the end.
final class ScrollEdgesView: UIView {
  var startThreshold: CGFloat = 48 { didSet { evaluate(force: false) } }
  var endThreshold: CGFloat = 240 { didSet { evaluate(force: false) } }
  var inverted = false { didSet { applyInversion() } }
  var keyboardDismiss: ScrollKeyboardDismiss = .none { didSet { applyKeyboardDismiss() } }
  var onEdgesChange: ((Bool, Bool) -> Void)? {
    didSet {
      reported = nil
      evaluate(force: true)
    }
  }

  private weak var scrollView: UIScrollView?
  private var observations: [NSKeyValueObservation] = []
  private var reported: (start: Bool, end: Bool)?
  private var reportedContentLength: CGFloat = 0
  private var pending = false

  override init(frame: CGRect) {
    super.init(frame: frame)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ScrollEdgesView is created in code.")
  }

  deinit {
    observations.forEach { $0.invalidate() }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attachIfNeeded()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { attachIfNeeded() }
  }

  func scrollToStart(animated: Bool) {
    attachIfNeeded()
    guard let scrollView else { return }
    let top = -scrollView.adjustedContentInset.top
    guard scrollView.contentOffset.y != top else { return }
    scrollView.setContentOffset(CGPoint(x: scrollView.contentOffset.x, y: top), animated: animated)
  }

  private func attachIfNeeded() {
    if let scrollView, scrollView.isDescendant(of: self) { return }
    observations.forEach { $0.invalidate() }
    observations = []
    scrollView = Self.firstScrollView(in: self)
    guard let scroll = scrollView else { return }
    observations = [
      scroll.observe(\.contentOffset) { [weak self] _, _ in self?.evaluate(force: false) },
      scroll.observe(\.contentSize) { [weak self] _, _ in self?.evaluate(force: false) },
      scroll.observe(\.bounds) { [weak self] _, _ in self?.evaluate(force: false) },
    ]
    applyInversion()
    applyKeyboardDismiss()
    evaluate(force: true)
  }

  private func applyInversion() {
    guard let scrollView else { return }
    // A flip around the centre keeps the frame the renderer sets equal to the view's bounds.
    let transform = inverted ? CGAffineTransform(scaleX: 1, y: -1) : .identity
    if scrollView.transform != transform { scrollView.transform = transform }
    // The indicator follows the flipped content; keep it on the trailing edge.
    scrollView.verticalScrollIndicatorInsets = .zero
  }

  private func applyKeyboardDismiss() {
    guard let scrollView else { return }
    switch keyboardDismiss {
    case .interactive: scrollView.keyboardDismissMode = .interactive
    case .ondrag: scrollView.keyboardDismissMode = .onDrag
    case .none: scrollView.keyboardDismissMode = .none
    }
  }

  private static func firstScrollView(in root: UIView) -> UIScrollView? {
    var queue = root.subviews
    while !queue.isEmpty {
      let view = queue.removeFirst()
      if let scroll = view as? UIScrollView { return scroll }
      queue.append(contentsOf: view.subviews)
    }
    return nil
  }

  /// KVO fires several times per frame; the crossing is computed now and reported once.
  private func evaluate(force: Bool) {
    guard let scroll = scrollView, onEdgesChange != nil else { return }
    let inset = scroll.adjustedContentInset
    let fromStart = scroll.contentOffset.y + inset.top
    let length = scroll.contentSize.height + inset.top + inset.bottom
    let fromEnd = length - scroll.bounds.height - fromStart
    let next = (start: fromStart <= startThreshold, end: fromEnd <= endThreshold)
    let grew = next.end && scroll.contentSize.height > reportedContentLength + 0.5
    if !force, let reported, reported == next, !grew { return }
    reported = next
    reportedContentLength = scroll.contentSize.height
    guard !pending else { return }
    pending = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.pending = false
      guard let state = self.reported else { return }
      self.onEdgesChange?(state.start, state.end)
    }
  }
}

final class HybridNativeScrollEdges: HybridNativeScrollEdgesSpec {
  typealias AllowedChildrenType = any View

  let view = ScrollEdgesView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var startThreshold: Double = 48 {
    didSet { view.startThreshold = CGFloat(startThreshold.isFinite ? max(startThreshold, 0) : 0) }
  }
  var endThreshold: Double = 240 {
    didSet { view.endThreshold = CGFloat(endThreshold.isFinite ? max(endThreshold, 0) : 0) }
  }
  var inverted = false {
    didSet { view.inverted = inverted }
  }
  var keyboardDismiss: ScrollKeyboardDismiss = .none {
    didSet { view.keyboardDismiss = keyboardDismiss }
  }
  var onEdgesChange: (any Callback<(Bool, Bool), Void>)? {
    didSet {
      guard let callback = onEdgesChange else {
        view.onEdgesChange = nil
        return
      }
      view.onEdgesChange = { start, end in
        do {
          try callback.callSync((start, end))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  func scrollToStart(animated: Bool) throws {
    view.scrollToStart(animated: animated && !UIAccessibility.isReduceMotionEnabled)
  }
}
