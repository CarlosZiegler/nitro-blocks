internal import Foundation
internal import QuartzCore
internal import UIKit

/// Something that follows a sheet on every frame: a riding control, the scrim or the handle.
protocol SheetObserver: AnyObject {
  /// A scrim makes the content behind the highest detent inaccessible.
  var dimsContent: Bool { get }
  func sheetDidUpdate(_ sheet: PersistentSheetView)
}

/// Why the person moved the sheet, as reported to JavaScript.
enum SheetReason: String {
  case drag, handle, scrim, keyboard, escape, accessibility
}

/// The sheet panel. It fills its container in layout and is translated down so only the current
/// height shows; touches above it miss it and reach the content behind. One pan recognizer moves
/// it, sharing the touch with the scroll view under the finger: below the highest detent the
/// sheet takes every vertical movement and holds the list still; at the highest detent the list
/// scrolls, and pulling down from the list's top moves the sheet again.
final class PersistentSheetView: UIView {
  var detents: [PersistentSheetDetent] = [] {
    didSet { if oldValue != detents { resolveHeights() } }
  }
  var springResponse: CGFloat = 0.3
  var springDamping: CGFloat = 0.86
  var reduceMotion = false {
    didSet { if reduceMotion, let spring { stopSpring(); setHeight(spring.target) } }
  }
  var dragEnabled = true {
    didSet { pan.isEnabled = dragEnabled }
  }
  var expandOnKeyboard = true
  var onSnap: ((Int, SheetReason) -> Void)?
  var onPosition: ((CGFloat, CGFloat) -> Void)?

  private(set) var heights: [CGFloat] = []
  /// The detent the sheet rests at or is moving to.
  private(set) var index = 0
  /// The visible height of the panel.
  private(set) var height: CGFloat = 0
  var isMoving: Bool { spring != nil || drag != nil }

  private let pan = UIPanGestureRecognizer()
  private let panDelegate = SheetPanDelegate()
  private var container: CGFloat = 0
  private var drag: SheetDrag?
  private var spring: SheetSpring?
  private var springStart: CFTimeInterval = 0
  private var displayLink: CADisplayLink?
  private let observers = NSHashTable<AnyObject>.weakObjects()
  private var positionQueued = false
  private weak var lockedScroll: UIScrollView?
  private var lockedOffset: CGFloat = 0
  private var lockObservation: NSKeyValueObservation?
  private var applyingLock = false
  private weak var keyboardScroll: UIScrollView?
  private var keyboardInset: CGFloat = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    panDelegate.sheet = self
    pan.delegate = panDelegate
    pan.addTarget(self, action: #selector(handlePan(_:)))
    addGestureRecognizer(pan)
    accessibilityContainerType = .semanticGroup
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("PersistentSheetView is created in code.")
  }

  deinit {
    displayLink?.invalidate()
    lockObservation?.invalidate()
    NotificationCenter.default.removeObserver(self)
  }

  // MARK: Observers

  func addObserver(_ observer: SheetObserver) {
    observers.add(observer)
    observer.sheetDidUpdate(self)
    updateModal()
  }

  func removeObserver(_ observer: SheetObserver) {
    observers.remove(observer)
    updateModal()
  }

  private var sheetObservers: [SheetObserver] {
    observers.allObjects.compactMap { $0 as? SheetObserver }
  }

  // MARK: Layout

  override func layoutSubviews() {
    super.layoutSubviews()
    if bounds.height != container {
      container = bounds.height
      resolveHeights()
    }
  }

  private func resolveHeights() {
    heights = SheetSnap.heights(detents, container: container)
    guard !heights.isEmpty else { return }
    index = min(max(index, 0), heights.count - 1)
    if drag != nil { return }
    if spring != nil {
      animate(toward: heights[index], velocity: currentVelocity)
    } else {
      setHeight(heights[index])
    }
    updateModal()
  }

  // MARK: Moving

  /// Moves to a detent without reporting it: the owner already chose it.
  func snapTo(_ target: Int, animated: Bool) {
    if drag != nil { cancelDrag() }
    index = target
    guard !heights.isEmpty else { return }
    index = min(max(target, 0), heights.count - 1)
    if animated {
      animate(toward: heights[index], velocity: currentVelocity)
    } else {
      stopSpring()
      setHeight(heights[index])
    }
    updateModal()
  }

  /// Moves to a detent the person chose and reports it.
  func move(to target: Int, velocity: CGFloat, reason: SheetReason) {
    guard heights.indices.contains(target) else { return }
    let changed = target != index
    index = target
    animate(toward: heights[target], velocity: velocity)
    updateModal()
    if changed { onSnap?(target, reason) }
  }

  /// The person can move the sheet: it is enabled and has somewhere to go.
  private var canMove: Bool { dragEnabled && heights.count > 1 }

  func step(by delta: Int, reason: SheetReason) -> Bool {
    guard canMove else { return false }
    let target = min(max(index + delta, 0), heights.count - 1)
    guard heights.indices.contains(target), target != index else { return false }
    move(to: target, velocity: 0, reason: reason)
    return true
  }

  /// The handle's tap: up one detent, and from the highest back to the lowest.
  func cycle(reason: SheetReason) -> Bool {
    guard canMove else { return false }
    move(to: index == heights.count - 1 ? 0 : index + 1, velocity: 0, reason: reason)
    return true
  }

  /// The scrim's tap: down to the second-highest detent.
  func lowerFromTop(reason: SheetReason) {
    guard canMove else { return }
    move(to: heights.count - 2, velocity: 0, reason: reason)
  }

  private var currentVelocity: CGFloat {
    guard let spring else { return 0 }
    return spring.state(at: CGFloat(CACurrentMediaTime() - springStart)).velocity
  }

  private func animate(toward goal: CGFloat, velocity: CGFloat) {
    if reduceMotion || window == nil || (abs(goal - height) < 0.5 && abs(velocity) < 8) {
      stopSpring()
      if reduceMotion, window != nil, abs(goal - height) >= 0.5 {
        // Reduce Motion: the panel and riding controls jump; follower opacity (the scrim)
        // crossfades, as the Dialog overlay does. Transforms are set with actions disabled.
        UIView.animate(withDuration: 0.2, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
          self.setHeight(goal)
        }
      } else {
        setHeight(goal)
      }
      return
    }
    spring = SheetSpring(
      from: height, to: goal, velocity: velocity, response: springResponse, dampingRatio: springDamping)
    springStart = CACurrentMediaTime()
    if displayLink == nil {
      let link = CADisplayLink(target: SheetFrameTarget(sheet: self), selector: #selector(SheetFrameTarget.tick(_:)))
      link.add(to: .main, forMode: .common)
      displayLink = link
    }
  }

  fileprivate func step(_ link: CADisplayLink) {
    guard let spring else {
      stopSpring()
      return
    }
    let state = spring.state(at: CGFloat(link.targetTimestamp - springStart))
    if spring.isSettled(state) {
      stopSpring()
      setHeight(spring.target)
    } else {
      setHeight(state.position)
    }
  }

  private func stopSpring() {
    spring = nil
    displayLink?.invalidate()
    displayLink = nil
  }

  private func setHeight(_ next: CGFloat) {
    height = next
    // The panel's bottom never lifts off the container, even while a spring overshoots.
    let offset = max(0, bounds.height - next)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer.transform = CATransform3DMakeTranslation(0, offset, 0)
    CATransaction.commit()
    for observer in sheetObservers { observer.sheetDidUpdate(self) }
    queuePosition()
  }

  /// JavaScript hears the position at most once per frame, and only when it asked.
  private func queuePosition() {
    guard onPosition != nil, !positionQueued else { return }
    positionQueued = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      positionQueued = false
      onPosition?(height, SheetSnap.progress(height, heights: heights))
    }
  }

  // MARK: Drag and scroll hand-off

  @objc private func handlePan(_ recognizer: UIPanGestureRecognizer) {
    let space = superview ?? self
    switch recognizer.state {
    case .began:
      beginDrag(scroll: verticalScroll(at: recognizer.location(in: self)))
      moveDrag(to: recognizer.translation(in: space).y)
    case .changed:
      moveDrag(to: recognizer.translation(in: space).y)
    case .ended:
      endDrag(velocity: -recognizer.velocity(in: space).y)
    case .cancelled, .failed:
      endDrag(velocity: 0)
    default:
      break
    }
  }

  /// Starts following a finger, catching a running spring where it is.
  func beginDrag(scroll: UIScrollView?) {
    stopSpring()
    unlock()
    let top = heights.last ?? height
    var next = SheetDrag(fingerHeight: height, sheetOwns: scroll == nil || height < top - 0.5)
    next.scroll = scroll
    if let scroll, next.sheetOwns { lock(scroll, at: scroll.contentOffset.y) }
    drag = next
  }

  /// `translation` is the finger's total vertical travel; positive is down.
  func moveDrag(to translation: CGFloat) {
    guard var current = drag, let lowest = heights.first, let top = heights.last else { return }
    let delta = translation - current.lastTranslation
    current.lastTranslation = translation
    if let scroll = current.scroll {
      let below = current.fingerHeight < top - 0.5
      let atTop = scroll.contentOffset.y <= Self.topOffset(scroll) + 0.5
      if delta < 0 {
        current.sheetOwns = below
      } else if delta > 0 {
        current.sheetOwns = below || atTop
      }
      if current.sheetOwns {
        lock(scroll, at: atTop ? Self.topOffset(scroll) : scroll.contentOffset.y)
      } else {
        unlock()
      }
    }
    if current.sheetOwns, delta != 0 {
      current.fingerHeight -= delta
      // With a list under the finger, travel past the top detent scrolls the list instead.
      if current.scroll != nil { current.fingerHeight = min(current.fingerHeight, top) }
      current.moved = true
      drag = current
      setHeight(SheetSnap.resist(current.fingerHeight, lower: lowest, upper: top, range: min(container * 0.1, 80)))
    } else {
      drag = current
    }
  }

  /// `velocity` is in points per second; positive grows the sheet.
  func endDrag(velocity: CGFloat) {
    guard let finished = drag else { return }
    drag = nil
    if let scroll = finished.scroll, lockedScroll === scroll {
      // The list starts decelerating after the finger lifts. Stop it where it was held.
      let offset = lockedOffset
      DispatchQueue.main.async { [weak self, weak scroll] in
        guard let self, let scroll, drag == nil, lockedScroll === scroll else { return }
        scroll.setContentOffset(CGPoint(x: scroll.contentOffset.x, y: offset), animated: false)
        unlock()
      }
    }
    guard finished.moved, !heights.isEmpty else { return }
    let fling = finished.sheetOwns ? velocity : 0
    move(to: SheetSnap.target(height: height, velocity: fling, heights: heights), velocity: fling, reason: .drag)
  }

  private func cancelDrag() {
    pan.isEnabled = false
    pan.isEnabled = dragEnabled
    drag = nil
    unlock()
  }

  func verticalScroll(at point: CGPoint) -> UIScrollView? {
    var current = hitTest(point, with: nil)
    while let view = current, view !== self {
      if let scroll = view as? UIScrollView, Self.scrollsVertically(scroll) { return scroll }
      current = view.superview
    }
    return nil
  }

  func firstVerticalScroll() -> UIScrollView? {
    var queue = subviews
    while !queue.isEmpty {
      let view = queue.removeFirst()
      if let scroll = view as? UIScrollView, Self.scrollsVertically(scroll) { return scroll }
      queue.append(contentsOf: view.subviews)
    }
    return nil
  }

  private static func scrollsVertically(_ scroll: UIScrollView) -> Bool {
    guard scroll.isScrollEnabled else { return false }
    let inset = scroll.adjustedContentInset
    return scroll.alwaysBounceVertical || scroll.contentSize.height + inset.top + inset.bottom > scroll.bounds.height + 1
  }

  static func topOffset(_ scroll: UIScrollView) -> CGFloat {
    -scroll.adjustedContentInset.top
  }

  private func lock(_ scroll: UIScrollView, at offset: CGFloat) {
    if lockedScroll !== scroll {
      unlock()
      lockedScroll = scroll
      lockObservation = scroll.observe(\.contentOffset, options: [.new]) { [weak self] scroll, _ in
        self?.enforceLock(scroll)
      }
    }
    lockedOffset = offset
    enforceLock(scroll)
  }

  private func enforceLock(_ scroll: UIScrollView) {
    guard !applyingLock, scroll === lockedScroll, abs(scroll.contentOffset.y - lockedOffset) > 0.01 else { return }
    applyingLock = true
    scroll.contentOffset.y = lockedOffset
    applyingLock = false
  }

  private func unlock() {
    lockObservation?.invalidate()
    lockObservation = nil
    lockedScroll = nil
  }

  // MARK: Window, keyboard and accessibility

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let center = NotificationCenter.default
    center.removeObserver(self)
    guard window != nil else {
      if let spring {
        stopSpring()
        setHeight(spring.target)
      }
      if drag != nil { cancelDrag() }
      removeKeyboardInset()
      return
    }
    center.addObserver(
      self, selector: #selector(keyboardWillChange(_:)),
      name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    center.addObserver(
      self, selector: #selector(keyboardWillHide(_:)),
      name: UIResponder.keyboardWillHideNotification, object: nil)
  }

  @objc private func keyboardWillChange(_ notification: Notification) {
    guard let window, let superview,
      let end = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
    else { return }
    guard let responder = Self.firstResponder(in: self) else {
      removeKeyboardInset()
      return
    }
    // The container's bottom edge, without the panel's own translation.
    let bottom = superview.convert(CGPoint(x: 0, y: center.y + bounds.height / 2), to: window).y
    let keyboardTop = window.convert(end, from: nil).minY
    let overlap = max(0, bottom - keyboardTop)
    guard overlap > 0 else {
      removeKeyboardInset()
      return
    }
    if expandOnKeyboard, canMove, index != heights.count - 1 {
      move(to: heights.count - 1, velocity: 0, reason: .keyboard)
    }
    let scroll = Self.enclosingScroll(of: responder, below: self) ?? firstVerticalScroll()
    applyKeyboardInset(overlap, to: scroll)
  }

  @objc private func keyboardWillHide(_ notification: Notification) {
    removeKeyboardInset()
  }

  /// The list under a focused field keeps its last rows reachable above the keyboard.
  private func applyKeyboardInset(_ amount: CGFloat, to scroll: UIScrollView?) {
    if keyboardScroll !== scroll { removeKeyboardInset() }
    guard let scroll else { return }
    let delta = amount - keyboardInset
    scroll.contentInset.bottom += delta
    scroll.verticalScrollIndicatorInsets.bottom += delta
    keyboardScroll = scroll
    keyboardInset = amount
  }

  private func removeKeyboardInset() {
    if let scroll = keyboardScroll {
      scroll.contentInset.bottom -= keyboardInset
      scroll.verticalScrollIndicatorInsets.bottom -= keyboardInset
    }
    keyboardScroll = nil
    keyboardInset = 0
  }

  private static func firstResponder(in view: UIView) -> UIView? {
    if view.isFirstResponder { return view }
    for child in view.subviews {
      if let found = firstResponder(in: child) { return found }
    }
    return nil
  }

  private static func enclosingScroll(of view: UIView, below root: UIView) -> UIScrollView? {
    var current = view.superview
    while let candidate = current, candidate !== root {
      if let scroll = candidate as? UIScrollView, scrollsVertically(scroll) { return scroll }
      current = candidate.superview
    }
    return nil
  }

  /// VoiceOver's escape gesture lowers the sheet to its lowest detent.
  override func accessibilityPerformEscape() -> Bool {
    guard canMove, index > 0 else { return false }
    move(to: 0, velocity: 0, reason: .escape)
    return true
  }

  /// With a scrim at the highest detent, the content behind is out of reach, also for VoiceOver.
  private func updateModal() {
    let dimmed = heights.count > 1 && index == heights.count - 1 && sheetObservers.contains { $0.dimsContent }
    if accessibilityViewIsModal != dimmed { accessibilityViewIsModal = dimmed }
  }

  fileprivate func shouldBeginPan() -> Bool {
    let velocity = pan.velocity(in: self)
    return !heights.isEmpty && abs(velocity.y) > abs(velocity.x)
  }
}

private struct SheetDrag {
  weak var scroll: UIScrollView?
  var lastTranslation: CGFloat = 0
  /// The height the finger asks for, before resistance past either end.
  var fingerHeight: CGFloat
  var sheetOwns: Bool
  var moved = false

  init(fingerHeight: CGFloat, sheetOwns: Bool) {
    self.fingerHeight = fingerHeight
    self.sheetOwns = sheetOwns
  }
}

/// Vertical drags only, together with the pan of any scroll view inside the sheet.
private final class SheetPanDelegate: NSObject, UIGestureRecognizerDelegate {
  weak var sheet: PersistentSheetView?

  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    sheet?.shouldBeginPan() ?? false
  }

  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    guard let sheet, let scroll = other.view as? UIScrollView else { return false }
    return other === scroll.panGestureRecognizer && scroll.isDescendant(of: sheet)
  }
}

/// The display link retains its target; this one holds the sheet weakly.
private final class SheetFrameTarget: NSObject {
  private weak var sheet: PersistentSheetView?

  init(sheet: PersistentSheetView) {
    self.sheet = sheet
  }

  @objc func tick(_ link: CADisplayLink) {
    guard let sheet else {
      link.invalidate()
      return
    }
    sheet.step(link)
  }
}
