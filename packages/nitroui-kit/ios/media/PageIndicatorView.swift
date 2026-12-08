internal import UIKit

/// Page dots drawn with Core Animation layers. The drawn position is fractional: the dot of each
/// page is weighted by how close the position is to it, so the active pill (stretch) or the
/// active color (dots) passes from one page to the next continuously. Linked to a carousel it
/// redraws on the strip's frames; standalone it springs to `progress`.
final class PageIndicatorView: UIView, StripPositionObserver {
  enum Kind { case dots, stretch }

  var count = 0 { didSet { if count != oldValue { setNeedsLayout() } } }
  var loops = false
  var kind: Kind = .stretch { didSet { setNeedsLayout() } }
  var dotSize: CGFloat = 8 { didSet { setNeedsLayout() } }
  var activeLength: CGFloat = 22 { didSet { setNeedsLayout() } }
  var spacing: CGFloat = 8 { didSet { setNeedsLayout() } }
  var activeColor: UIColor = .label { didSet { setNeedsLayout() } }
  var inactiveColor: UIColor = .tertiaryLabel { didSet { setNeedsLayout() } }
  var maxVisible = 7 { didSet { setNeedsLayout() } }
  var forcedDirection: UIUserInterfaceLayoutDirection?
  var reducedMotion = false
  var springDuration = 0.3
  var springDamping = 0.86
  var interactive = true { didSet { updateAccessibility() } }
  var label = "" { didSet { updateAccessibility() } }
  var values: [String] = [] { didSet { updateAccessibility() } }
  var onSelect: ((Int, PageIndicatorSelectReason) -> Void)?

  var linkId = "" {
    didSet {
      guard linkId != oldValue else { return }
      StripLinks.stopObserving(oldValue, self)
      linked = false
      if window != nil { StripLinks.observe(linkId, self) }
    }
  }

  /// The page JavaScript selected; the drawn position springs to it unless a strip drives it.
  var target: CGFloat = 0 {
    didSet {
      guard target != oldValue, !linked else { return }
      springToTarget()
    }
  }

  private var shown: CGFloat = 0
  private var linked = false
  private var dots: [CALayer] = []
  /// The page the first dot layer showed in the last drawing.
  private var drawnFirst = 0
  private let spring = MediaSpring()

  override init(frame: CGRect) {
    super.init(frame: frame)
    spring.onChange = { [weak self] value in
      self?.shown = value
      self?.redraw()
    }
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped(_:))))
    updateAccessibility()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("PageIndicatorView is created in code.")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      StripLinks.stopObserving(linkId, self)
      linked = false
      spring.stop()
    } else {
      StripLinks.observe(linkId, self)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    redraw()
  }

  func stripMoved(_ position: StripPosition) {
    linked = true
    spring.stop()
    shown = position.progress
    if position.count != count { count = position.count }
    loops = position.loops
    redraw()
    updateAccessibility()
  }

  private func springToTarget() {
    var from = shown
    let pages = CGFloat(max(count, 1))
    // A looping indicator takes the short way from the last page to the first.
    if loops, count > 1 {
      if target - from > pages / 2 { from += pages }
      if from - target > pages / 2 { from -= pages }
    }
    if reducedMotion || window == nil {
      spring.set(target)
    } else {
      spring.animate(from: from, to: target, duration: springDuration, dampingRatio: springDamping)
    }
    updateAccessibility()
  }

  // MARK: Drawing

  private var mirrored: Bool {
    (forcedDirection ?? effectiveUserInterfaceLayoutDirection) == .rightToLeft
  }

  /// How much page `index` is the active one at the drawn position, 0…1. Wraps when looping.
  private func weight(_ index: Int, at position: CGFloat) -> CGFloat {
    var distance = abs(position - CGFloat(index))
    if loops, count > 1 { distance = min(distance, CGFloat(count) - distance) }
    return max(0, 1 - distance)
  }

  private func redraw() {
    let pages = max(count, 0)
    var position = shown
    if loops, pages > 0 {
      position = position.truncatingRemainder(dividingBy: CGFloat(pages))
      if position < 0 { position += CGFloat(pages) }
    } else {
      position = min(max(position, 0), CGFloat(max(pages - 1, 0)))
    }
    let visible = max(1, min(pages, maxVisible))
    // The window of drawn pages slides with the position, so dots scroll as smoothly as they morph.
    let windowStart = pages > visible ? min(max(position - CGFloat(visible - 1) / 2, 0), CGFloat(pages - visible)) : 0
    let first = max(0, Int(floor(windowStart)) - 1)
    let last = min(pages - 1, Int(ceil(windowStart)) + visible)
    let needed = max(0, last - first + 1)
    drawnFirst = first
    while dots.count < needed {
      let dot = CALayer()
      dot.cornerCurve = .circular
      layer.addSublayer(dot)
      dots.append(dot)
    }
    let extra = kind == .stretch ? max(activeLength - dotSize, 0) : 0
    let pitch = dotSize + spacing
    let total = CGFloat(visible) * dotSize + CGFloat(max(visible - 1, 0)) * spacing + extra
    let originX = (bounds.width - total) / 2
    let midY = bounds.height / 2
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for (slot, dot) in dots.enumerated() {
      let index = first + slot
      guard slot < needed, index < pages else {
        dot.isHidden = true
        continue
      }
      dot.isHidden = false
      // x of page `index`: its slot in the window plus the share of the pill left of it.
      var growthBefore: CGFloat = 0
      for page in first..<index { growthBefore += weight(page, at: position) * extra }
      let leadingShift = (windowStart - CGFloat(first)) * pitch
      let active = weight(index, at: position)
      let width = dotSize + active * extra
      let x = originX + CGFloat(index - first) * pitch - leadingShift + growthBefore
      // Pages beyond the window's edges shrink and fade as the window slides over them.
      let slotPosition = CGFloat(index) - windowStart
      let ramp = { (distance: CGFloat) in min(max(0.5 + 0.5 * distance, 0), 1) }
      var scale: CGFloat = 1
      if windowStart > 0.01 { scale = min(scale, ramp(slotPosition)) }
      if windowStart < CGFloat(pages - visible) - 0.01 { scale = min(scale, ramp(CGFloat(visible - 1) - slotPosition)) }
      if slotPosition < -0.99 || slotPosition > CGFloat(visible) - 0.01 { scale = 0 }
      let height = dotSize * scale
      let drawnWidth = max(width - dotSize * (1 - scale), height)
      var frame = CGRect(x: x + (width - drawnWidth) / 2, y: midY - height / 2, width: drawnWidth, height: height)
      if mirrored { frame.origin.x = bounds.width - frame.maxX }
      dot.frame = frame
      dot.cornerRadius = height / 2
      dot.backgroundColor = inactiveColor.blended(with: activeColor, amount: active).cgColor
      dot.opacity = scale <= 0 ? 0 : 1
    }
    CATransaction.commit()
  }

  // MARK: Interaction

  private var selectedPage: Int {
    guard count > 0 else { return 0 }
    // An unlinked indicator reports the page JavaScript selected while the dots still move.
    let rounded = Int((linked ? shown : target).rounded())
    return ((rounded % count) + count) % count
  }

  @objc private func tapped(_ recognizer: UITapGestureRecognizer) {
    guard interactive, count > 0 else { return }
    let x = recognizer.location(in: self).x
    var nearest = selectedPage
    var best = CGFloat.greatestFiniteMagnitude
    for (slot, dot) in dots.enumerated() where !dot.isHidden && dot.opacity > 0 {
      let distance = abs(dot.frame.midX - x)
      if distance < best {
        best = distance
        nearest = slot
      }
    }
    let page = min(drawnFirst + nearest, count - 1)
    guard page != selectedPage else { return }
    onSelect?(page, .tap)
  }

  private func updateAccessibility() {
    isAccessibilityElement = !label.isEmpty
    accessibilityLabel = label.isEmpty ? nil : label
    accessibilityTraits = interactive ? .adjustable : .none
    let page = selectedPage
    accessibilityValue = page < values.count ? values[page] : nil
  }

  private func adjust(_ delta: Int) {
    guard interactive, count > 0 else { return }
    var page = selectedPage + delta
    if loops { page = ((page % count) + count) % count }
    guard page >= 0, page < count else { return }
    onSelect?(page, .accessibility)
  }

  override func accessibilityIncrement() { adjust(1) }
  override func accessibilityDecrement() { adjust(-1) }
}
