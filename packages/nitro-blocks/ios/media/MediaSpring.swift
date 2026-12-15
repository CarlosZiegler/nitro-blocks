internal import QuartzCore
internal import UIKit

/// A critically or under-damped spring on the display's frames for one scalar: a scroll offset, a
/// transition progress, a page position. Retargeting keeps the current value and velocity, so an
/// interrupted move continues from where it is on screen instead of jumping.
final class MediaSpring {
  private(set) var value: CGFloat = 0
  private(set) var velocity: CGFloat = 0
  private(set) var target: CGFloat = 0
  private var stiffness: CGFloat = 1
  private var damping: CGFloat = 1
  private var link: CADisplayLink?
  private var lastTimestamp: CFTimeInterval?
  private var arrived: (() -> Void)?
  /// Called on every frame with the new value, and once more when the spring lands.
  var onChange: ((CGFloat) -> Void)?

  var isRunning: Bool { link != nil }

  /// Animate from `from` (or the current value) to `target` with a perceptual `duration` in seconds.
  /// `velocity` is in units per second; nil keeps the current velocity.
  func animate(
    from: CGFloat? = nil,
    to target: CGFloat,
    velocity: CGFloat? = nil,
    duration: Double,
    dampingRatio: Double,
    arrived: (() -> Void)? = nil
  ) {
    if let from { value = from }
    if let velocity { self.velocity = velocity }
    self.target = target
    self.arrived = arrived
    let omega = 2 * CGFloat.pi / CGFloat(max(duration, 0.01))
    stiffness = omega * omega
    damping = 2 * CGFloat(min(max(dampingRatio, 0.05), 2)) * omega
    if link == nil {
      lastTimestamp = nil
      let link = CADisplayLink(target: Ticker(self), selector: #selector(Ticker.step(_:)))
      link.add(to: .main, forMode: .common)
      self.link = link
    }
  }

  /// Jump to `value` at rest.
  func set(_ value: CGFloat) {
    stop()
    self.value = value
    target = value
    velocity = 0
    onChange?(value)
  }

  /// Stop where it is. A later `animate` starts from the stopped value and velocity zero.
  func stop() {
    link?.invalidate()
    link = nil
    arrived = nil
    velocity = 0
  }

  deinit { link?.invalidate() }

  fileprivate func step(_ link: CADisplayLink) {
    let now = link.targetTimestamp
    let elapsed = min(max(now - (lastTimestamp ?? link.timestamp), 0), 1.0 / 20)
    lastTimestamp = now
    var remaining = CGFloat(elapsed)
    // Fixed substeps keep the integration stable at 60 and 120 Hz.
    let substep: CGFloat = 1.0 / 480
    while remaining > 0 {
      let dt = min(substep, remaining)
      let force = -stiffness * (value - target) - damping * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    let scale = max(abs(target), 1)
    if abs(value - target) < 0.0005 * scale, abs(velocity) < 0.01 * scale {
      value = target
      let done = arrived
      stop()
      onChange?(value)
      done?()
      return
    }
    onChange?(value)
  }

  private final class Ticker: NSObject {
    weak var owner: MediaSpring?
    init(_ owner: MediaSpring) { self.owner = owner }
    @objc func step(_ link: CADisplayLink) {
      guard let owner else {
        link.invalidate()
        return
      }
      owner.step(link)
    }
  }
}

/// A page position a carousel shares with the page indicators of the same link id.
struct StripPosition: Equatable {
  /// The item index, fractional while the strip moves. Wraps into 0..<count when it loops.
  var progress: CGFloat
  var count: Int
  var loops: Bool
}

protocol StripPositionObserver: AnyObject {
  func stripMoved(_ position: StripPosition)
}

/// Native-only link between a carousel and its page indicators, so dots follow the finger on
/// every frame without a JavaScript round trip.
enum StripLinks {
  private final class Entry {
    var last: StripPosition?
    let observers = NSHashTable<AnyObject>.weakObjects()
  }

  private static var entries: [String: Entry] = [:]

  static func publish(_ id: String, _ position: StripPosition) {
    guard !id.isEmpty else { return }
    let entry = entries[id] ?? Entry()
    entries[id] = entry
    guard entry.last != position else { return }
    entry.last = position
    for case let observer as StripPositionObserver in entry.observers.allObjects {
      observer.stripMoved(position)
    }
  }

  static func observe(_ id: String, _ observer: StripPositionObserver) {
    guard !id.isEmpty else { return }
    let entry = entries[id] ?? Entry()
    entries[id] = entry
    entry.observers.add(observer)
    if let last = entry.last { observer.stripMoved(last) }
  }

  static func stopObserving(_ id: String, _ observer: StripPositionObserver) {
    guard let entry = entries[id] else { return }
    entry.observers.remove(observer)
    prune(id)
  }

  /// A carousel leaving the screen clears its last position so a new strip starts clean.
  static func retire(_ id: String) {
    entries[id]?.last = nil
    prune(id)
  }

  private static func prune(_ id: String) {
    guard let entry = entries[id], entry.last == nil, entry.observers.allObjects.isEmpty else { return }
    entries[id] = nil
  }
}

extension UIColor {
  /// Linear blend in sRGB, for colors that morph with a position.
  func blended(with other: UIColor, amount: CGFloat) -> UIColor {
    var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
    var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
    getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
    other.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
    let t = min(max(amount, 0), 1)
    return UIColor(red: r1 + (r2 - r1) * t, green: g1 + (g2 - g1) * t, blue: b1 + (b2 - b1) * t, alpha: a1 + (a2 - a1) * t)
  }

}
