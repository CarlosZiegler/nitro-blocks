internal import UIKit

/// The carousel's scroll view. React lays the mounted items out at their content positions; this
/// view owns everything that happens per frame: snapping to resting offsets, programmatic moves on
/// a spring, autoplay, the scale and parallax effects, the position page indicators follow and
/// VoiceOver adjustment. JavaScript hears only when the index, the visible range or the size change.
final class CarouselStripView: UIScrollView, UIScrollViewDelegate {
  enum Effect { case none, scale, parallax }

  // Geometry from JavaScript.
  private(set) var snapOffsets: [CGFloat] = []
  private(set) var cycleLength: CGFloat = 0
  private(set) var virtualCount = 0
  private(set) var contentLength: CGFloat = 0
  var restingIndex = 0

  var forcedDirection: UIUserInterfaceLayoutDirection?
  var effect: Effect = .none { didSet { if effect != oldValue { updateEffects() } } }
  var effectIntensity: CGFloat = 1 { didSet { updateEffects() } }
  var pageSnap = true
  var autoplayInterval: TimeInterval = 0 { didSet { if autoplayInterval != oldValue { scheduleAutoplay() } } }
  var reducedMotion = false {
    didSet {
      guard reducedMotion, spring.isRunning else { return }
      // Reduce Motion turning on mid-move lands at once.
      spring.stop()
      contentOffset.x = snap(currentIndex)
    }
  }
  var springDuration = 0.45
  var springDamping = 1.0
  var adjustable = true { didSet { updateAccessibility() } }
  var label = "" { didSet { updateAccessibility() } }
  var values: [String] = [] { didSet { updateAccessibility() } }
  var hint: String? { didSet { updateAccessibility() } }
  var linkId = "" {
    didSet {
      guard linkId != oldValue else { return }
      StripLinks.retire(oldValue)
      publishPosition()
    }
  }

  var onIndexChange: ((Int, CarouselMoveReason) -> Void)?
  var onVisibleRangeChange: ((Int, Int) -> Void)?
  var onViewportChange: ((CGSize) -> Void)?
  var onSettle: ((Int) -> Void)?
  var onActivate: (() -> Void)? { didSet { updateAccessibility() } }

  /// Item frames React mounted, in no particular order.
  private(set) var items: [UIView] = []
  /// The repeated-strip index the strip rests on or is moving to.
  private(set) var currentIndex = 0
  private var dragStartIndex = 0
  private var reportedRange: (Int, Int)?
  private var reportedViewport: CGSize = .zero
  private var appliedGeometry: (offsets: [CGFloat], cycle: CGFloat, count: Int, length: CGFloat)?
  private let spring = MediaSpring()
  private var autoplayTimer: Timer?
  private var effectsScheduled = false
  private var mirrored = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    delegate = self
    decelerationRate = .fast
    showsHorizontalScrollIndicator = false
    showsVerticalScrollIndicator = false
    alwaysBounceHorizontal = true
    alwaysBounceVertical = false
    contentInsetAdjustmentBehavior = .never
    scrollsToTop = false
    clipsToBounds = true
    spring.onChange = { [weak self] value in
      self?.contentOffset.x = value
    }
    NotificationCenter.default.addObserver(
      self, selector: #selector(voiceOverChanged), name: UIAccessibility.voiceOverStatusDidChangeNotification, object: nil)
    updateAccessibility()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("CarouselStripView is created in code.")
  }

  deinit {
    autoplayTimer?.invalidate()
    StripLinks.retire(linkId)
  }

  // MARK: Geometry

  var itemCount: Int { snapOffsets.count }

  func setGeometry(offsets: [CGFloat], cycle: CGFloat, count: Int, length: CGFloat) {
    snapOffsets = offsets
    cycleLength = cycle
    virtualCount = count
    contentLength = length
  }

  /// Apply new geometry after a props update. A changed layout or data set puts the strip back on
  /// `restingIndex` without animation; otherwise nothing moves.
  func applyGeometry() {
    let next = (snapOffsets, cycleLength, virtualCount, contentLength)
    let changed = appliedGeometry.map { $0.offsets != next.0 || $0.cycle != next.1 || $0.count != next.2 || $0.length != next.3 } ?? true
    appliedGeometry = (next.0, next.1, next.2, next.3)
    contentSize = CGSize(width: max(contentLength, bounds.width), height: bounds.height)
    guard changed, virtualCount > 0 else { return }
    // A move cut short by the new layout lands at once, so it still reports its settle.
    let interrupted = spring.isRunning
    spring.stop()
    currentIndex = clamp(restingIndex)
    contentOffset = CGPoint(x: snap(currentIndex), y: 0)
    reportedRange = nil
    reportVisibleRange()
    publishPosition()
    scheduleEffects()
    if interrupted { settleAfterMove(currentIndex) } else { scheduleAutoplay() }
    updateAccessibility()
  }

  /// Resting offset of repeated-strip index `index`; the same formula as `snapOffset` in TypeScript.
  func snap(_ index: Int) -> CGFloat {
    let count = itemCount
    guard count > 0 else { return 0 }
    let item = ((index % count) + count) % count
    let cycle = CGFloat(Int(floor(Double(index) / Double(count))))
    return cycle * cycleLength + snapOffsets[item]
  }

  private func clamp(_ index: Int) -> Int {
    min(max(index, 0), max(virtualCount - 1, 0))
  }

  /// The repeated-strip position for an offset, fractional between two resting offsets.
  func position(at offset: CGFloat) -> CGFloat {
    guard virtualCount > 0 else { return 0 }
    var low = 0
    var high = virtualCount - 1
    if offset <= snap(0) { return 0 }
    if offset >= snap(high) { return CGFloat(high) }
    while low + 1 < high {
      let middle = (low + high) / 2
      if snap(middle) <= offset { low = middle } else { high = middle }
    }
    let start = snap(low)
    let end = snap(high)
    guard end > start else { return CGFloat(low) }
    return CGFloat(low) + (offset - start) / (end - start)
  }

  private func nearestIndex(to offset: CGFloat) -> Int {
    clamp(Int(position(at: offset).rounded()))
  }

  // MARK: Layout

  override func layoutSubviews() {
    super.layoutSubviews()
    updateMirroring()
    if contentSize.height != bounds.height || contentSize.width < bounds.width {
      contentSize = CGSize(width: max(contentLength, bounds.width), height: bounds.height)
    }
    if bounds.size != reportedViewport, bounds.width > 0 {
      reportedViewport = bounds.size
      let size = bounds.size
      DispatchQueue.main.async { [weak self] in self?.onViewportChange?(size) }
    }
    updateEffects()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      spring.stop()
      autoplayTimer?.invalidate()
      autoplayTimer = nil
    } else {
      scheduleAutoplay()
      publishPosition()
    }
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    updateMirroring()
  }

  func addItem(_ view: UIView) {
    if !items.contains(where: { $0 === view }) { items.append(view) }
    scheduleEffects()
  }

  func removeItem(_ view: UIView) {
    items.removeAll { $0 === view }
    view.transform = .identity
    view.subviews.first?.transform = .identity
  }

  /// Items get their frames in the renderer's layout pass after they are added; place the effect
  /// and the mirror once that pass has run, before the frame is drawn.
  func scheduleEffects() {
    guard !effectsScheduled else { return }
    effectsScheduled = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.effectsScheduled = false
      self.updateEffects()
    }
  }

  private func updateMirroring() {
    let direction = forcedDirection ?? effectiveUserInterfaceLayoutDirection
    let next = direction == .rightToLeft
    guard next != mirrored else { return }
    mirrored = next
    // Mirror the strip; every item is mirrored back so its content reads normally.
    transform = mirrored ? CGAffineTransform(scaleX: -1, y: 1) : .identity
    updateEffects()
  }

  private func updateEffects() {
    let viewportCenter = contentOffset.x + bounds.width / 2
    let strength = reducedMotion ? 0 : min(max(effectIntensity, 0), 1)
    for item in items {
      let width = max(item.bounds.width, 1)
      let distance = min(max((item.center.x - viewportCenter) / width, -1.5), 1.5)
      var itemTransform: CGAffineTransform = mirrored ? CGAffineTransform(scaleX: -1, y: 1) : .identity
      var innerTransform = CGAffineTransform.identity
      switch effect {
      case .none:
        break
      case .scale:
        let scale = 1 - min(abs(distance), 1) * 0.12 * strength
        itemTransform = itemTransform.scaledBy(x: scale, y: scale)
      case .parallax:
        // The inner layer lags behind the frame, so the picture slides more slowly than the card.
        let shift = -distance * width * 0.3 * strength
        innerTransform = CGAffineTransform(translationX: mirrored ? -shift : shift, y: 0)
      }
      if item.transform != itemTransform { item.transform = itemTransform }
      if let inner = item.subviews.first, inner.transform != innerTransform { inner.transform = innerTransform }
      item.alpha = effect == .scale ? 1 - min(abs(distance), 1) * 0.3 * strength : 1
    }
  }

  // MARK: Scrolling

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    updateEffects()
    publishPosition()
    reportVisibleRange()
    if UIAccessibility.isVoiceOverRunning, !isTracking, !isDragging, !isDecelerating, !spring.isRunning {
      scheduleExternalSettle()
    }
  }

  private var externalSettleScheduled = false

  /// VoiceOver scrolls an item that gains focus into view without a drag; rest on it and select it.
  private func scheduleExternalSettle() {
    guard !externalSettleScheduled else { return }
    externalSettleScheduled = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.externalSettleScheduled = false
      guard !self.isTracking, !self.isDragging, !self.isDecelerating, !self.spring.isRunning, self.virtualCount > 0 else { return }
      guard abs(self.contentOffset.x - self.snap(self.currentIndex)) > 1 else { return }
      self.move(to: self.nearestIndex(to: self.contentOffset.x), animated: false, reason: .accessibility)
    }
  }

  func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
    spring.stop()
    stopAutoplay()
    dragStartIndex = nearestIndex(to: contentOffset.x)
  }

  func scrollViewWillEndDragging(
    _ scrollView: UIScrollView,
    withVelocity velocity: CGPoint,
    targetContentOffset: UnsafeMutablePointer<CGPoint>
  ) {
    guard virtualCount > 0 else { return }
    let target: Int
    if pageSnap {
      // One item per swipe: a flick moves one item in its direction, a slow release settles on
      // the nearest item, never more than one away from where the drag began.
      let nearest = nearestIndex(to: contentOffset.x)
      if abs(velocity.x) > 0.25 {
        target = clamp(dragStartIndex + (velocity.x > 0 ? 1 : -1))
      } else {
        target = min(max(nearest, dragStartIndex - 1), dragStartIndex + 1)
      }
    } else {
      target = nearestIndex(to: targetContentOffset.pointee.x)
    }
    let index = clamp(target)
    targetContentOffset.pointee.x = snap(index)
    if index != currentIndex {
      currentIndex = index
      emitIndex(index, .swipe)
    }
  }

  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { settle() }
  }

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {
    settle()
  }

  private func settle() {
    // A release exactly on a resting offset skips deceleration; land on the chosen item.
    let resting = snap(currentIndex)
    if abs(contentOffset.x - resting) > 0.5 {
      move(to: currentIndex, animated: !reducedMotion, reason: nil)
      return
    }
    let index = currentIndex
    DispatchQueue.main.async { [weak self] in self?.onSettle?(index) }
    scheduleAutoplay()
  }

  /// Move to a repeated-strip index. `reason` reports the move to JavaScript; nil means it asked.
  func move(to index: Int, animated: Bool, reason: CarouselMoveReason?) {
    guard virtualCount > 0 else { return }
    let target = clamp(index)
    let changed = target != currentIndex
    currentIndex = target
    if changed, let reason { emitIndex(target, reason) } else { updateAccessibility() }
    let destination = snap(target)
    if !animated || reducedMotion || window == nil {
      spring.stop()
      setContentOffset(CGPoint(x: destination, y: 0), animated: false)
      settleAfterMove(target)
      return
    }
    // A long jump starts next to the destination, so it does not stream every item past.
    let from = nearestIndex(to: contentOffset.x)
    if abs(from - target) > 2 {
      spring.stop()
      let lead = clamp(target + (from < target ? -1 : 1))
      contentOffset.x = snap(lead)
    }
    spring.animate(
      from: contentOffset.x, to: destination, duration: springDuration, dampingRatio: springDamping
    ) { [weak self] in
      self?.settleAfterMove(target)
    }
  }

  private func settleAfterMove(_ index: Int) {
    DispatchQueue.main.async { [weak self] in self?.onSettle?(index) }
    scheduleAutoplay()
  }

  private func emitIndex(_ index: Int, _ reason: CarouselMoveReason) {
    updateAccessibility()
    DispatchQueue.main.async { [weak self] in self?.onIndexChange?(index, reason) }
  }

  private func publishPosition() {
    guard window != nil, itemCount > 0 else { return }
    let count = itemCount
    let virtual = position(at: contentOffset.x)
    let loops = cycleLength > 0
    var progress = virtual
    if loops {
      progress = virtual.truncatingRemainder(dividingBy: CGFloat(count))
      if progress < 0 { progress += CGFloat(count) }
    }
    StripLinks.publish(linkId, StripPosition(progress: progress, count: count, loops: loops))
  }

  private func reportVisibleRange() {
    guard virtualCount > 0, bounds.width > 0 else { return }
    let offset = contentOffset.x
    var low = 0
    var high = virtualCount - 1
    let minimum = offset - bounds.width
    while low < high {
      let middle = (low + high) / 2
      if snap(middle) <= minimum { low = middle + 1 } else { high = middle }
    }
    let first = low
    var last = first
    let maximum = offset + bounds.width
    while last + 1 < virtualCount, snap(last + 1) < maximum { last += 1 }
    if let reported = reportedRange, reported == (first, last) { return }
    reportedRange = (first, last)
    DispatchQueue.main.async { [weak self] in self?.onVisibleRangeChange?(first, last) }
  }

  // MARK: Autoplay

  private var autoplayAllowed: Bool {
    autoplayInterval > 0 && !reducedMotion && window != nil && virtualCount > 1 && isScrollEnabled
      && !UIAccessibility.isVoiceOverRunning
  }

  private func stopAutoplay() {
    autoplayTimer?.invalidate()
    autoplayTimer = nil
  }

  /// Restart the countdown: after each move, a person's touch or a settings change.
  func scheduleAutoplay() {
    stopAutoplay()
    guard autoplayAllowed, !isDragging, !isDecelerating else { return }
    // A held touch may end without any scroll delegate callback. Wait for it before restarting.
    let waitingForRelease = isTracking
    let timer = Timer(timeInterval: waitingForRelease ? 0.1 : autoplayInterval, repeats: false) { [weak self] _ in
      if waitingForRelease { self?.scheduleAutoplay() } else { self?.advance() }
    }
    RunLoop.main.add(timer, forMode: .common)
    autoplayTimer = timer
  }

  private func advance() {
    autoplayTimer = nil
    guard autoplayAllowed, !isTracking, !isDragging, !isDecelerating, !spring.isRunning else {
      scheduleAutoplay()
      return
    }
    // A strip without a loop rewinds to the first item after the last.
    let next = currentIndex + 1 < virtualCount ? currentIndex + 1 : 0
    move(to: next, animated: true, reason: .autoplay)
  }

  @objc private func voiceOverChanged() {
    scheduleAutoplay()
  }

  // MARK: Accessibility

  private func updateAccessibility() {
    isAccessibilityElement = adjustable
    accessibilityLabel = label.isEmpty ? nil : label
    accessibilityHint = hint
    var traits: UIAccessibilityTraits = adjustable ? .adjustable : []
    if adjustable, onActivate != nil { traits.insert(.button) }
    accessibilityTraits = traits
    let count = itemCount
    if count > 0, !values.isEmpty {
      let item = ((currentIndex % count) + count) % count
      accessibilityValue = item < values.count ? values[item] : nil
    } else {
      accessibilityValue = nil
    }
  }

  private func step(_ delta: Int) -> Bool {
    let target = currentIndex + delta
    guard target >= 0, target < virtualCount, isScrollEnabled else { return false }
    move(to: target, animated: true, reason: .accessibility)
    return true
  }

  override func accessibilityIncrement() {
    _ = step(1)
  }

  override func accessibilityDecrement() {
    _ = step(-1)
  }

  override func accessibilityActivate() -> Bool {
    guard let onActivate else { return false }
    onActivate()
    return true
  }

  override func accessibilityScroll(_ direction: UIAccessibilityScrollDirection) -> Bool {
    let forward: Bool
    switch direction {
    case .left: forward = !mirrored
    case .right: forward = mirrored
    case .next: forward = true
    case .previous: forward = false
    default: return false
    }
    guard step(forward ? 1 : -1) else { return false }
    UIAccessibility.post(notification: .pageScrolled, argument: accessibilityValue)
    return true
  }
}
