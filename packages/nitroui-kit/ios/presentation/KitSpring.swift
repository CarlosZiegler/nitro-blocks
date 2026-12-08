internal import QuartzCore
internal import UIKit

/// One value that springs toward a target on the display's frames, for transitions a gesture can
/// take over: retargeting keeps the value and its velocity, so a close that interrupts an open
/// reverses from where the content is, and a released drag continues at the finger's speed.
final class KitSpring {
  private(set) var value: CGFloat = 0
  private(set) var velocity: CGFloat = 0
  private(set) var target: CGFloat = 0
  private var stiffness: CGFloat = 1
  private var damping: CGFloat = 1
  private var link: CADisplayLink?
  private var lastFrame: CFTimeInterval?
  private var arrival: (() -> Void)?
  var onChange: ((CGFloat) -> Void)?

  var isRunning: Bool { link != nil }

  /// Spring to `target` with a perceptual `duration` (seconds) and damping ratio, optionally with
  /// a starting `velocity` in units per second. `arrived` runs once it rests there, never when a
  /// later call retargets it first.
  func animate(
    to target: CGFloat, duration: Double, dampingRatio: Double,
    velocity: CGFloat? = nil, arrived: (() -> Void)? = nil
  ) {
    self.target = target
    arrival = arrived
    if let velocity { self.velocity = velocity }
    let omega = 2 * CGFloat.pi / CGFloat(max(duration, 0.01))
    stiffness = omega * omega
    damping = 2 * CGFloat(min(max(dampingRatio, 0.05), 2)) * omega
    guard link == nil else { return }
    lastFrame = nil
    let link = CADisplayLink(target: FrameTarget(self), selector: #selector(FrameTarget.frame(_:)))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  /// Move to `value` now, e.g. while a finger drags, and stop any running spring.
  func set(_ value: CGFloat, arrived: (() -> Void)? = nil) {
    stop()
    self.value = value
    target = value
    velocity = 0
    onChange?(value)
    arrived?()
  }

  func stop() {
    link?.invalidate()
    link = nil
    arrival = nil
  }

  deinit { link?.invalidate() }

  fileprivate func step(_ link: CADisplayLink) {
    let now = link.targetTimestamp
    let elapsed = min(max(now - (lastFrame ?? link.timestamp), 0), 1.0 / 20)
    lastFrame = now
    // Fixed substeps keep the integration stable at 60 and 120 Hz alike.
    var remaining = CGFloat(elapsed)
    let substep: CGFloat = 1.0 / 480
    while remaining > 0 {
      let dt = min(substep, remaining)
      let force = -stiffness * (value - target) - damping * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    if abs(value - target) < 0.0005, abs(velocity) < 0.005 {
      value = target
      velocity = 0
      let done = arrival
      stop()
      onChange?(value)
      done?()
      return
    }
    onChange?(value)
  }

  private final class FrameTarget: NSObject {
    weak var owner: KitSpring?
    init(_ owner: KitSpring) { self.owner = owner }
    @objc func frame(_ link: CADisplayLink) {
      guard let owner else { return link.invalidate() }
      owner.step(link)
    }
  }
}

/// The keyboard's frame in screen coordinates, kept by one observer for every floating panel.
final class KeyboardFrame {
  static let shared = KeyboardFrame()
  private(set) var screenFrame: CGRect = .zero
  private var observers: [UUID: () -> Void] = [:]

  private init() {
    let center = NotificationCenter.default
    center.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] note in
      self?.update((note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue ?? .zero)
    }
    center.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { [weak self] _ in
      self?.update(.zero)
    }
  }

  private func update(_ frame: CGRect) {
    screenFrame = frame
    for observer in observers.values { observer() }
  }

  /// The part of `window` the keyboard covers, in the window's coordinates.
  func overlap(in window: UIWindow) -> CGRect {
    guard !screenFrame.isEmpty else { return .zero }
    let local = window.convert(screenFrame, from: window.screen.coordinateSpace)
    return local.intersection(window.bounds)
  }

  func observe(_ observer: @escaping () -> Void) -> UUID {
    let id = UUID()
    observers[id] = observer
    return id
  }

  func remove(_ id: UUID) { observers[id] = nil }
}
