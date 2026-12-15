internal import Dispatch
internal import NitroModules
internal import NitroUIRenderer
internal import QuartzCore
internal import UIKit

/// Finds the first `UIScrollView` below it (a NitroUI `List` keeps its collection view one level
/// down), scrolls it at a steady speed while `velocity` is not zero and reports offset changes.
final class ScrollBridgeView: UIView {
  var onScroll: (() -> Void)?
  var velocity: CGFloat = 0 { didSet { updateDisplayLink() } }

  private weak var scrollView: UIScrollView?
  private var observation: NSKeyValueObservation?
  private var displayLink: CADisplayLink?
  private var lastTimestamp: CFTimeInterval?
  private var reportedThisFrame = false

  override init(frame: CGRect) {
    super.init(frame: frame)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ScrollBridgeView is created in code.")
  }

  deinit {
    observation?.invalidate()
    displayLink?.invalidate()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attachIfNeeded()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      displayLink?.invalidate()
      displayLink = nil
    } else {
      attachIfNeeded()
      updateDisplayLink()
    }
  }

  private func attachIfNeeded() {
    if let scrollView, scrollView.isDescendant(of: self) { return }
    observation?.invalidate()
    observation = nil
    scrollView = Self.firstScrollView(in: self)
    guard let scrollView else { return }
    observation = scrollView.observe(\.contentOffset, options: [.new]) { [weak self] _, _ in
      self?.reportScroll()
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

  /// KVO can fire several times per frame; JavaScript measures once.
  private func reportScroll() {
    guard onScroll != nil, !reportedThisFrame else { return }
    reportedThisFrame = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.reportedThisFrame = false
      self.onScroll?()
    }
  }

  private func updateDisplayLink() {
    guard velocity != 0, window != nil else {
      displayLink?.invalidate()
      displayLink = nil
      lastTimestamp = nil
      return
    }
    guard displayLink == nil else { return }
    let link = CADisplayLink(target: self, selector: #selector(step(_:)))
    link.add(to: .main, forMode: .common)
    displayLink = link
  }

  @objc private func step(_ link: CADisplayLink) {
    attachIfNeeded()
    guard let scrollView else { return }
    let previous = lastTimestamp ?? link.timestamp
    lastTimestamp = link.timestamp
    // A long frame must not throw the content far: cap the step at two 60 Hz frames.
    let elapsed = min(link.timestamp - previous, 1.0 / 30.0)
    let inset = scrollView.adjustedContentInset
    let minimum = -inset.top
    let maximum = max(minimum, scrollView.contentSize.height + inset.bottom - scrollView.bounds.height)
    let current = scrollView.contentOffset.y
    let next = min(max(current + velocity * CGFloat(elapsed), minimum), maximum)
    guard abs(next - current) >= 0.5 / max(traitCollection.displayScale, 1) else { return }
    scrollView.contentOffset.y = next
  }
}

final class HybridNativeScrollBridge: HybridNativeScrollBridgeSpec {
  typealias AllowedChildrenType = any View

  let view = ScrollBridgeView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var autoScrollVelocity: Double = 0 {
    didSet { view.velocity = autoScrollVelocity.isFinite ? CGFloat(autoScrollVelocity) : 0 }
  }
  var onScroll: (any Callback<(), Void>)? {
    didSet {
      guard let callback = onScroll else {
        view.onScroll = nil
        return
      }
      view.onScroll = {
        do {
          try callback.callSync()
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }
}
