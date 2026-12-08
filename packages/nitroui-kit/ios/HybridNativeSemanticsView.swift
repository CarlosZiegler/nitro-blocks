internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// One accessibility element that can also be pressed. A `PressTracker` follows the finger, so a
/// tap anywhere on the element counts, including on passive content such as its text and icon
/// tiles, while a nested control or pressable keeps its own touches. Scrolls and sheet drags take
/// the touch away. It stays a `UIControl` so `sendActions(for: .touchUpInside)` and UIKit tooling
/// still activate it, but UIControl's own touch tracking is off: it only fires on touches that hit
/// the control itself, never on its content.
final class SemanticsControl: UIControl, PressTrackingHost {
  var activate: ((Bool) -> Bool)? {
    didSet { updateTracking() }
  }
  override var isEnabled: Bool {
    didSet { updateTracking() }
  }
  /// Follows the pressed state, e.g. for a card's press scale.
  var onPressedChange: ((Bool) -> Void)?

  let tracker = PressTracker()
  private var pressedAppearance: (target: CALayer, restingOpacity: Float)?
  /// Share of the resting opacity while pressed. The theme sets it from `motion.pressedOpacity`.
  var pressedOpacity: Float = 0.7 {
    didSet {
      if let appearance = pressedAppearance, appearance.target === layer {
        layer.opacity = appearance.restingOpacity * pressedOpacity
      }
    }
  }
  /// Seconds the highlight takes to fade out. Zero, e.g. under reduced motion, releases at once
  /// and ends a fade that is already running.
  var releaseDuration: Double = 0.15 {
    didSet {
      if releaseDuration <= 0 { endRelease() }
    }
  }
  /// Above zero, the press tints the background to this opacity instead of dimming the element, so
  /// the text of a full-width row stays steady. The theme sets it from `motion.highlightOpacity`.
  var highlightOpacity: Float = 0 {
    didSet {
      guard highlightOpacity != oldValue else { return }
      endRelease()
      restorePressOpacity(animated: false)
      if highlightOpacity <= 0 {
        highlightLayer?.removeFromSuperlayer()
        highlightLayer = nil
      }
      if isHighlighted { applyPressOpacity() }
    }
  }
  var highlightColor: UIColor = .label {
    didSet { highlightLayer?.backgroundColor = highlightColor.cgColor }
  }
  private var highlightLayer: CALayer?
  private static let releaseKey = "semanticsPressRelease"
  /// Below one, the element also shrinks while pressed: a firm press-in, then a spring back.
  var pressedScale: CGFloat = 1 {
    didSet {
      guard pressedScale == 1, oldValue != 1 else { return }
      layer.removeAllAnimations()
      transform = .identity
    }
  }
  var pressInDuration: TimeInterval = 0.08
  var scaleReleaseDuration: TimeInterval = 0.3
  var scaleReleaseDampingRatio: CGFloat = 0.86

  var hitBounds: CGRect { bounds }

  override init(frame: CGRect) {
    super.init(frame: frame)
    tracker.isEnabled = false
    tracker.onPressedChange = { [weak self] pressed in self?.isHighlighted = pressed }
    tracker.onPress = { [weak self] in _ = self?.activate?(true) }
    addGestureRecognizer(tracker)
    addTarget(self, action: #selector(didTap), for: .touchUpInside)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  private var activatable: Bool { activate != nil }

  private func updateTracking() {
    let enabled = isEnabled && activatable
    if tracker.isEnabled != enabled { tracker.isEnabled = enabled }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let highlightLayer else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    highlightLayer.frame = bounds
    highlightLayer.cornerRadius = layer.cornerRadius
    highlightLayer.cornerCurve = layer.cornerCurve
    CATransaction.commit()
  }

  override func traitCollectionDidChange(_ previous: UITraitCollection?) {
    super.traitCollectionDidChange(previous)
    highlightLayer?.backgroundColor = highlightColor.resolvedColor(with: traitCollection).cgColor
  }

  /// The layer the press changes: a tint behind the content, or the whole element.
  private func pressLayer() -> CALayer {
    guard highlightOpacity > 0 else { return layer }
    let tint: CALayer
    if let highlightLayer {
      tint = highlightLayer
    } else {
      tint = CALayer()
      tint.opacity = 0
      tint.actions = ["opacity": NSNull(), "bounds": NSNull(), "position": NSNull()]
      highlightLayer = tint
    }
    tint.backgroundColor = highlightColor.resolvedColor(with: traitCollection).cgColor
    tint.frame = bounds
    tint.cornerRadius = layer.cornerRadius
    tint.cornerCurve = layer.cornerCurve
    // Behind every child, including one the renderer inserted since the last press.
    layer.insertSublayer(tint, at: 0)
    return tint
  }

  /// Retargets from the scale on screen, so a quick second press never restarts from rest.
  private func animateScale(pressed: Bool) {
    guard pressedScale != 1 else { return }
    let scale = pressed ? pressedScale : 1
    UIView.animate(
      withDuration: pressed ? pressInDuration : scaleReleaseDuration, delay: 0,
      usingSpringWithDamping: pressed ? 1 : scaleReleaseDampingRatio, initialSpringVelocity: 0,
      options: [.allowUserInteraction, .beginFromCurrentState]
    ) {
      self.transform = CGAffineTransform(scaleX: scale, y: scale)
    }
  }

  private func endRelease() {
    layer.removeAnimation(forKey: Self.releaseKey)
    highlightLayer?.removeAnimation(forKey: Self.releaseKey)
  }

  private func applyPressOpacity() {
    let target = pressLayer()
    let restingOpacity = target.opacity
    pressedAppearance = (target, restingOpacity)
    target.opacity = target === layer ? restingOpacity * pressedOpacity : highlightOpacity
  }

  private func restorePressOpacity(animated: Bool) {
    guard let (target, restingOpacity) = pressedAppearance else { return }
    pressedAppearance = nil
    let pressed = target.opacity
    target.opacity = restingOpacity
    // The tracker keeps a quick tap pressed briefly. The fade shows its release.
    guard animated, releaseDuration > 0, pressed != restingOpacity else { return }
    let release = CABasicAnimation(keyPath: "opacity")
    release.fromValue = pressed
    release.toValue = restingOpacity
    release.duration = releaseDuration
    release.timingFunction = CAMediaTimingFunction(name: .easeOut)
    target.add(release, forKey: Self.releaseKey)
  }

  override var isHighlighted: Bool {
    didSet {
      guard isHighlighted != oldValue else { return }
      if isHighlighted {
        endRelease()
        applyPressOpacity()
      } else {
        restorePressOpacity(animated: true)
      }
      animateScale(pressed: isHighlighted)
      onPressedChange?(isHighlighted)
    }
  }

  @objc private func didTap() {
    _ = activate?(true)
  }

  // The tracker owns the press. Responders above must not see the same touch as their own tap.
  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    if !activatable { super.touchesBegan(touches, with: event) }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    if !activatable { super.touchesMoved(touches, with: event) }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    if !activatable { super.touchesEnded(touches, with: event) }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    tracker.cancelTouches(touches)
    if !activatable { super.touchesCancelled(touches, with: event) }
  }

  override func accessibilityActivate() -> Bool {
    return activate?(false) ?? super.accessibilityActivate()
  }

  #if DEBUG
  /// Taps the element the way a finger would: hit-tests the window at `point` (local
  /// coordinates), checks that the touch belongs to this element's press, then runs the tracker.
  func probeTap(at point: CGPoint) -> String {
    guard let window else { return "detached" }
    guard let hit = window.hitTest(convert(point, to: window), with: nil) else { return "no-hit" }
    guard hit === self || hit.isDescendant(of: self) else { return "covered:\(type(of: hit))" }
    guard tracker.isEnabled, tracker.owns(hit) else { return "not-owned" }
    guard tracker.probeTouch("begin", at: point), tracker.probeTouch("end", at: point) else { return "ignored" }
    return "pressed"
  }

  /// Reports model opacity during or after a synthetic press.
  func probePressLook(phase: String) -> String {
    if phase == "tap" || phase == "press" { isHighlighted = true }
    if phase == "release" { isHighlighted = false }
    let look = String(format: "element:%.2f tint:%.2f", layer.opacity, highlightLayer?.opacity ?? 0)
    if phase == "tap" { isHighlighted = false }
    return look
  }
  #endif
}

final class HybridNativeSemanticsView: HybridNativeSemanticsViewSpec {
  typealias AllowedChildrenType = any View

  let view = SemanticsControl()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label: String?
  var role: String?
  var value: String?
  var hint: String?
  var checked: String?
  var selected = false
  var disabled = false
  var busy = false
  var busyLabel: String?
  var heading = false
  var accessibilityHidden = false
  var actions: [AccessibilityAction] = []
  var onActivate: (any Callback<(), Void>)?
  var onActivateWithOrigin: (any Callback<Bool, Void>)?
  var pressedOpacity: Double = 0.7 {
    didSet { view.pressedOpacity = Float(pressedOpacity) }
  }
  var releaseDuration: Double = 0.15 {
    didSet { view.releaseDuration = releaseDuration }
  }
  var highlightOpacity: Double = 0 {
    didSet { view.highlightOpacity = Float(highlightOpacity) }
  }
  var highlightColor: Double? {
    didSet { view.highlightColor = highlightColor.map { UIColor(rgba: UInt32($0)) } ?? .label }
  }
  var pressedScale: Double = 1 {
    didSet { view.pressedScale = CGFloat(pressedScale) }
  }
  var pressInDuration: Double = 0.08 {
    didSet { view.pressInDuration = pressInDuration }
  }
  var scaleReleaseDuration: Double = 0.3 {
    didSet { view.scaleReleaseDuration = scaleReleaseDuration }
  }
  var scaleReleaseDampingRatio: Double = 0.86 {
    didSet { view.scaleReleaseDampingRatio = CGFloat(scaleReleaseDampingRatio) }
  }

  func afterUpdate() {
    view.isAccessibilityElement = !accessibilityHidden && role != "group" && (label != nil || role != nil || heading)
    view.accessibilityElementsHidden = accessibilityHidden
    view.accessibilityLabel = label
    view.accessibilityHint = hint
    view.accessibilityValue = [value, checked, busy ? busyLabel : nil]
      .compactMap { $0 }.joined(separator: ", ").nilIfEmpty
    view.isEnabled = !disabled
    view.activate = onActivate == nil && onActivateWithOrigin == nil ? nil : { [weak self] fromTouch in
      guard let self, !self.disabled, self.view.window != nil else { return false }
      if let action = self.onActivateWithOrigin {
        do {
          try action.callSync(fromTouch)
          return true
        } catch {
          UIErrorHandler.report(error)
          return false
        }
      }
      return self.onActivate.map { self.perform($0) } ?? false
    }

    var traits: UIAccessibilityTraits = []
    switch role {
    case "button", "checkbox", "switch", "radio", "tab", "menuitem": traits.insert(.button)
    case "link": traits.insert(.link)
    case "image": traits.insert(.image)
    case "text", "alert": traits.insert(.staticText)
    case "slider": traits.insert(.adjustable)
    case "progressbar": traits.formUnion([.staticText, .updatesFrequently])
    case "search": traits.insert(.searchField)
    default: break
    }
    if heading { traits.insert(.header) }
    if selected { traits.insert(.selected) }
    if disabled { traits.insert(.notEnabled) }
    view.accessibilityTraits = traits
    view.accessibilityCustomActions = disabled ? nil : actions.map { action in
      UIAccessibilityCustomAction(name: action.name) { [weak self] _ in
        self?.perform(action.perform) ?? false
      }
    }
  }

  private func perform(_ action: any Callback<(), Void>) -> Bool {
    guard !disabled, view.window != nil else { return false }
    do {
      try action.callSync()
      return true
    } catch {
      UIErrorHandler.report(error)
      return false
    }
  }
}

private extension String {
  var nilIfEmpty: String? { isEmpty ? nil : self }
}
