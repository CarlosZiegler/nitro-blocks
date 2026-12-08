internal import UIKit
internal import UIKit.UIGestureRecognizerSubclass

/// A view whose touches a `PressTracker` follows. `hitBounds` is the area a press stays inside.
protocol PressTrackingHost: UIView {
  var hitBounds: CGRect { get }
}

/// Follows one finger the way UIKit controls do: pressed while it is over the view (with some
/// slack), released when it leaves, a press when it lifts inside, nothing when a scroll or a
/// sheet drag takes the touch. It never cancels or delays touches for the content, so an
/// interactive Liquid Glass surface inside still reacts.
final class PressTracker: UIGestureRecognizer, UIGestureRecognizerDelegate {
  var onPressedChange: ((Bool) -> Void)?
  var onPress: (() -> Void)?
  var onLongPress: (() -> Void)?
  var longPressDuration: TimeInterval = 0.5

  /// How far a finger can drift past the touch area before the press lets go.
  private let slack: CGFloat = 32
  /// Inside scrolling content the highlight waits like UIKit's, so a swipe does not flash it.
  private let scrollingPressDelay: TimeInterval = 0.08
  /// A finished tap keeps its pressed look at least this long. Inside scrolling content a quick tap
  /// lifts before the delayed highlight, and a press that ends in the frame it starts is never drawn.
  static let minimumVisiblePress: TimeInterval = 0.1

  private weak var touch: UITouch?
  private var tracking = false
  private var pressed = false
  private var inside = false
  private var revealed = false
  private var longPressClaimed = false
  private var actionDelivered = false
  private var reveal: DispatchWorkItem?
  private var longPress: DispatchWorkItem?
  private var pressedAt: CFTimeInterval = 0
  /// The release of a finished tap that is still showing its press.
  private var tapRelease: DispatchWorkItem?
  private var scrollPans: [UIPanGestureRecognizer] = []

  init() {
    super.init(target: nil, action: nil)
    addTarget(self, action: #selector(handleState))
    delegate = self
    cancelsTouchesInView = false
    delaysTouchesEnded = false
  }

  override var isEnabled: Bool {
    didSet {
      guard !isEnabled else { return }
      cancelTapRelease()
      clearTracking()
    }
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    // One finger presses. Any other finger is ignored.
    guard touch == nil, let first = touches.first else {
      for extra in touches { ignore(extra, for: event) }
      return
    }
    for extra in touches where extra !== first { ignore(extra, for: event) }
    touch = first
    beginTracking()
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let touch, touches.contains(touch), let host = view else { return }
    moveTracking(to: touch.location(in: host))
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let touch, touches.contains(touch), let host = view else { return }
    endTracking(at: touch.location(in: host))
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    cancelTouches(touches)
  }

  func cancelTouches(_ touches: Set<UITouch>) {
    guard let touch, touches.contains(touch) else { return }
    cancelTracking()
  }

  override func reset() {
    super.reset()
    clearTracking()
  }

  private func beginTracking() {
    guard isEnabled, state == .possible, !tracking else { return }
    // The previous tap's held press ends here; this touch shows its own.
    if tapRelease != nil {
      cancelTapRelease()
      setPressed(false)
    }
    tracking = true
    inside = true
    let scrollViews = enclosingScrollViews
    scrollPans = scrollViews.map(\.panGestureRecognizer)
    for pan in scrollPans { pan.addTarget(self, action: #selector(scrollPanChanged(_:))) }
    if scrollViews.contains(where: \.delaysContentTouches) {
      let work = DispatchWorkItem { [weak self] in self?.revealPress() }
      reveal = work
      DispatchQueue.main.asyncAfter(deadline: .now() + scrollingPressDelay, execute: work)
    } else {
      revealPress()
    }
    if tracking, onLongPress != nil {
      let work = DispatchWorkItem { [weak self] in self?.fireLongPress() }
      longPress = work
      DispatchQueue.main.asyncAfter(deadline: .now() + longPressDuration, execute: work)
    }
  }

  private func moveTracking(to point: CGPoint) {
    guard tracking else { return }
    inside = isInside(point)
    if !inside { longPress?.cancel() }
    setPressed(revealed && inside)
  }

  private func endTracking(at point: CGPoint) {
    guard tracking else { return }
    let recognizes = state == .began || (state == .possible && isInside(point))
    guard recognizes else {
      cancelTracking()
      return
    }
    if !longPressClaimed {
      // A quick tap lifts before the delayed highlight. Show its press long enough to be seen.
      if !revealed { setPressed(true) }
      holdTapRelease()
    }
    stopTracking()
    if isEnabled { state = .ended }
  }

  private func cancelTracking() {
    cancelTapRelease()
    if state == .possible { state = .failed }
    else if state == .began { state = .cancelled }
    clearTracking()
  }

  private func clearTracking() {
    longPressClaimed = false
    actionDelivered = false
    stopTracking()
  }

  private func stopTracking() {
    tracking = false
    touch = nil
    inside = false
    revealed = false
    reveal?.cancel()
    longPress?.cancel()
    reveal = nil
    longPress = nil
    for pan in scrollPans { pan.removeTarget(self, action: #selector(scrollPanChanged(_:))) }
    scrollPans.removeAll()
    // A finished tap that is still showing its press releases itself.
    if tapRelease == nil { setPressed(false) }
  }

  private func holdTapRelease() {
    let hold = Self.minimumVisiblePress - (CACurrentMediaTime() - pressedAt)
    guard pressed, hold > 0 else { return }
    let work = DispatchWorkItem { [weak self] in
      self?.tapRelease = nil
      self?.setPressed(false)
    }
    tapRelease = work
    DispatchQueue.main.asyncAfter(deadline: .now() + hold, execute: work)
  }

  private func cancelTapRelease() {
    tapRelease?.cancel()
    tapRelease = nil
  }

  private func revealPress() {
    guard tracking, state == .possible || state == .began else { return }
    revealed = true
    setPressed(inside)
  }

  private func fireLongPress() {
    guard tracking, inside, state == .possible, onLongPress != nil else { return }
    longPressClaimed = true
    state = .began
  }

  @objc private func handleState() {
    guard isEnabled, !actionDelivered, state == .began || state == .ended else { return }
    actionDelivered = true
    if longPressClaimed {
      onLongPress?()
    } else if state == .ended {
      onPress?()
    }
  }

  private func setPressed(_ next: Bool) {
    guard pressed != next else { return }
    pressed = next
    if next { pressedAt = CACurrentMediaTime() }
    onPressedChange?(next)
  }

  private func isInside(_ point: CGPoint) -> Bool {
    guard let host = view as? PressTrackingHost else { return false }
    return host.hitBounds.insetBy(dx: -slack, dy: -slack).contains(point)
  }

  private var enclosingScrollViews: [UIScrollView] {
    guard let parent = view?.superview else { return [] }
    return sequence(first: parent, next: { $0.superview }).compactMap {
      guard let scroll = $0 as? UIScrollView, scroll.isScrollEnabled else { return nil }
      return scroll
    }
  }

  @objc private func scrollPanChanged(_ pan: UIPanGestureRecognizer) {
    // UIKit can fail a possible recognizer without sending it touchesCancelled or a target action.
    guard tracking, pan.state == .began || pan.state == .changed else { return }
    cancelTracking()
  }

  // A nested control or pressable owns the touches that start on it.
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    owns(touch.view)
  }

  /// Whether a touch whose hit view is `hit` belongs to this press. Passive content (text, icons,
  /// tiles) does; a nested control, pressable or activatable semantics element keeps its own.
  func owns(_ hit: UIView?) -> Bool {
    var current = hit
    while let candidate = current, candidate !== view {
      if candidate is PressableView { return false }
      if let semantics = candidate as? SemanticsControl {
        if semantics.activate != nil { return false }
      } else if let control = candidate as? UIControl, control.isEnabled {
        return false
      }
      current = candidate.superview
    }
    return true
  }

  // Scrolls, sheet drags and edge swipes take the touch away. Anything else, such as the glass
  // interaction, runs alongside the press.
  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    !(other is UIPanGestureRecognizer)
  }

  #if DEBUG
  /// Runs the tracker with local coordinates and lets UIKit deliver target actions.
  /// The harness advances the ancestor pan because it has no UITouch stream.
  func probeTouch(_ phase: String, at point: CGPoint) -> Bool {
    switch phase {
    case "begin":
      guard isEnabled, !tracking, state == .possible,
            let host = view as? PressTrackingHost, host.point(inside: point, with: nil) else { return false }
      beginTracking()
    case "move":
      guard tracking else { return false }
      moveTracking(to: point)
    case "end":
      guard tracking else { return false }
      endTracking(at: point)
    case "recognized":
      return state == .began || state == .ended
    case "tracking":
      return tracking
    case "pan":
      guard tracking, state == .possible, let pan = scrollPans.first else { return false }
      pan.state = .began
    default:
      return false
    }
    return true
  }
  #endif
}
