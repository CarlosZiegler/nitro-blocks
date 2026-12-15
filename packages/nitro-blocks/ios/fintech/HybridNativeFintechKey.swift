internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class FintechKeyButton: UIButton {
  var repeatEnabled = false
  var reducedMotion = false { didSet { if reducedMotion { settle(pressed: isHighlighted) } } }
  var pressedScale = 0.97
  var pressIn = 0.08
  var release = 0.15
  var fill = UIColor.clear {
    didSet {
      if oldValue != fill { settle(pressed: isHighlighted) }
    }
  }
  var fire: ((Bool, Bool) -> Void)?
  private var repeatTimer: Timer?
  private var didRepeat = false
  private var pressAnimator: UIViewPropertyAnimator?

  override var isHighlighted: Bool { didSet { if oldValue != isHighlighted { updateHighlight() } } }
  override var isEnabled: Bool { didSet { if !isEnabled { stopRepeat(); isHighlighted = false } } }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(super.sizeThatFits(size))
  }

  override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
    guard super.beginTracking(touch, with: event) else { return false }
    didRepeat = false
    if repeatEnabled { scheduleRepeat(after: 0.38, repeating: false) }
    return true
  }

  override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
    let tracks = super.continueTracking(touch, with: event)
    if !bounds.contains(touch.location(in: self)) { stopRepeat() }
    return tracks
  }

  override func endTracking(_ touch: UITouch?, with event: UIEvent?) {
    let shouldFire = !didRepeat && isEnabled && touch.map { bounds.contains($0.location(in: self)) } == true
    stopRepeat()
    super.endTracking(touch, with: event)
    if shouldFire { fire?(false, true) }
  }

  override func cancelTracking(with event: UIEvent?) {
    stopRepeat()
    super.cancelTracking(with: event)
  }

  override func accessibilityActivate() -> Bool {
    guard isEnabled else { return false }
    fire?(false, false)
    return true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { stopRepeat(); settle(pressed: false) }
  }

  private func scheduleRepeat(after interval: Double, repeating: Bool) {
    let timer = Timer(timeInterval: interval, repeats: repeating) { [weak self] _ in
      guard let self, self.isEnabled, self.window != nil else { return }
      self.didRepeat = true
      self.fire?(true, true)
      if !repeating && self.isEnabled && self.window != nil {
        self.scheduleRepeat(after: 0.085, repeating: true)
      }
    }
    repeatTimer = timer
    RunLoop.main.add(timer, forMode: .common)
  }

  private func stopRepeat() {
    repeatTimer?.invalidate()
    repeatTimer = nil
  }

  private func settle(pressed: Bool) {
    pressAnimator?.stopAnimation(true)
    pressAnimator = nil
    let scale = pressed && !reducedMotion ? pressedScale : 1
    titleLabel?.transform = CGAffineTransform(scaleX: scale, y: scale)
    backgroundColor = pressed ? fill.withAlphaComponent(0.65) : fill
  }

  private func updateHighlight() {
    if reducedMotion { settle(pressed: isHighlighted); return }
    let pressed = isHighlighted
    let visible = titleLabel?.layer.presentation()?.affineTransform() ?? titleLabel?.transform ?? .identity
    pressAnimator?.stopAnimation(true)
    titleLabel?.transform = visible
    let scale = pressed ? pressedScale : 1
    let animator = UIViewPropertyAnimator(duration: pressed ? pressIn : release, curve: .easeOut) { [weak self] in
      self?.titleLabel?.transform = CGAffineTransform(scaleX: scale, y: scale)
      self?.backgroundColor = pressed ? self?.fill.withAlphaComponent(0.65) : self?.fill
    }
    pressAnimator = animator
    animator.startAnimation()
  }
}

final class HybridNativeFintechKey: HybridNativeFintechKeySpec {
  typealias AllowedChildrenType = Never
  let view = FintechKeyButton(type: .custom)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var glyph = "" { didSet { view.setTitle(glyph, for: .normal) } }
  var disabled = false { didSet { view.isEnabled = !disabled } }
  var repeats = false { didSet { view.repeatEnabled = repeats } }
  var reducedMotion = false { didSet { view.reducedMotion = reducedMotion } }
  var foreground: Double = 255 { didSet { view.setTitleColor(UIColor(rgba: UInt32(foreground)), for: .normal) } }
  var background: Double = 0 { didSet { view.fill = UIColor(rgba: UInt32(background)) } }
  var pressedScale = 0.97 { didSet { view.pressedScale = pressedScale } }
  var pressIn = 0.08 { didSet { view.pressIn = pressIn } }
  var release = 0.15 { didSet { view.release = release } }
  var onKey: (any Callback<(Bool, Bool), Void>)?

  override init() throws {
    try super.init()
    view.isAccessibilityElement = true
    view.layer.cornerRadius = 16
    view.titleLabel?.font = UIFont.preferredFont(forTextStyle: .title2)
    view.titleLabel?.adjustsFontForContentSizeCategory = true
    view.titleLabel?.adjustsFontSizeToFitWidth = true
    view.titleLabel?.minimumScaleFactor = 0.65
    view.fire = { [weak self] repeatKey, touch in
      do { try self?.onKey?.callSync((repeatKey, touch)) } catch { UIErrorHandler.report(error) }
    }
    registerSelectionMeasure(layoutNode, view: view)
  }
}
