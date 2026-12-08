internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The drawer's panel. A plain container that `HybridNativeDrawer` recognizes among its children.
final class HybridNativeDrawerPanel: HybridNativeDrawerPanelSpec {
  typealias AllowedChildrenType = any View

  let view = UIView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
}

/// The layer that holds the panel. It covers the drawer so the panel keeps the frame React gave
/// it, slides by its transform and only takes touches on the panel itself.
private final class DrawerPanelLayer: UIView {
  weak var panel: UIView?
  var onEscape: (() -> Bool)?

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    guard let panel, !panel.isHidden else { return false }
    return panel.frame.contains(point)
  }

  override var canBecomeFirstResponder: Bool { true }

  override var keyCommands: [UIKeyCommand]? { [escapeCommand] }

  private lazy var escapeCommand: UIKeyCommand = {
    let command = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escape))
    command.wantsPriorityOverSystemBehavior = true
    return command
  }()

  @objc private func escape() { _ = onEscape?() }

  override func accessibilityPerformEscape() -> Bool { onEscape?() ?? false }
}

private final class DrawerRootView: UIView {
  let contentLayer = UIView()
  let scrim = UIView()
  let panelLayer = DrawerPanelLayer()
  var onLayout: (() -> Void)?
  var onWindow: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    scrim.isHidden = true
    scrim.isAccessibilityElement = false
    scrim.accessibilityElementsHidden = true
    panelLayer.isHidden = true
    for layer in [contentLayer, scrim, panelLayer] { addSubview(layer) }
  }

  required init?(coder: NSCoder) { nil }

  override func layoutSubviews() {
    super.layoutSubviews()
    for layer in [contentLayer, scrim] { layer.frame = bounds }
    let transform = panelLayer.transform
    panelLayer.transform = .identity
    panelLayer.frame = bounds
    panelLayer.transform = transform
    onLayout?()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    onWindow?()
  }
}

/// A side panel over (modal) or beside (dismissible, permanent) the content. One progress value
/// drives the panel's slide and the scrim's fade; the scrim never moves. Gestures and keys ask
/// React through `onOpenRequest`, and the host follows `open`.
final class HybridNativeDrawer: HybridNativeDrawerSpec {
  typealias AllowedChildrenType = any View

  private let root = DrawerRootView()
  var view: UIView { root }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var open = false
  var mode: DrawerMode = .modal
  var side: DrawerSide = .start
  var swipeToOpen = true
  var edgeWidth: Double = 24
  var swipeToClose = true
  var scrimColor: Double?
  var dismissOnScrimPress = true
  var label = ""
  var motion = DrawerMotion(enterDuration: 0.3, enterDampingRatio: 0.86, exitDuration: 0.24, reduced: false)
  var revision: Double = 0
  var onOpenRequest: (any Callback<(Bool, String), Void>)?
  var onEdge: (any Callback<Bool, Void>)?

  private let spring = KitSpring()
  private let pan = UIPanGestureRecognizer()
  private let scrimTap = UITapGestureRecognizer()
  private let gestureDelegate = DrawerGestureDelegate()
  private var appliedOpen: Bool?
  private var appliedRevision: Double = 0
  private var target = false
  private var dragging = false
  private var dragStart: CGFloat = 0
  private var fading = false
  private var right: Bool?
  private var modalShown = false
  private weak var previousFocus: AnyObject?
  private weak var backSwipe: UIGestureRecognizer?

  override init() throws {
    try super.init()
    spring.onChange = { [weak self] _ in self?.render() }
    root.onLayout = { [weak self] in self?.render() }
    root.onWindow = { [weak self] in self?.attachToNavigation() }
    root.panelLayer.onEscape = { [weak self] in
      guard let self, self.target, self.mode != .permanent else { return false }
      self.request(false, reason: "escape")
      return true
    }
    pan.maximumNumberOfTouches = 1
    pan.delegate = gestureDelegate
    pan.addTarget(self, action: #selector(panned(_:)))
    root.addGestureRecognizer(pan)
    scrimTap.addTarget(self, action: #selector(scrimPressed))
    root.scrim.addGestureRecognizer(scrimTap)
    gestureDelegate.shouldBegin = { [weak self] recognizer in self?.shouldBegin(recognizer) ?? false }
  }

  // MARK: - Children

  private func layer(for child: any HybridViewSpec) -> UIView {
    child is HybridNativeDrawerPanel ? root.panelLayer : root.contentLayer
  }

  func appendChild(child: any HybridViewSpec) throws {
    let parent = layer(for: child)
    parent.addSubview(child.view)
    if parent === root.panelLayer { root.panelLayer.panel = child.view }
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    guard child !== beforeChild else { return }
    let parent = layer(for: child)
    if beforeChild.view.superview === parent {
      parent.insertSubview(child.view, belowSubview: beforeChild.view)
    } else {
      parent.addSubview(child.view)
    }
    if parent === root.panelLayer { root.panelLayer.panel = child.view }
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    if root.panelLayer.panel === child.view { root.panelLayer.panel = nil }
    child.view.removeFromSuperview()
    child.parentReference = nil
  }

  func setFrame(frame: Frame) throws {
    root.frame = CGRect(x: frame.x, y: frame.y, width: frame.width, height: frame.height)
    root.setNeedsLayout()
  }

  func snapshot() throws -> String {
    let edge = (right ?? false) ? "right" : "left"
    let modal = root.panelLayer.accessibilityViewIsModal
    return "{\"progress\":\(spring.value),\"target\":\(target),\"edge\":\"\(edge)\",\"mode\":\"\(mode.stringValue)\","
      + "\"dragging\":\(dragging),\"modal\":\(modal),\"scrim\":\(root.scrim.alpha)}"
  }

  // MARK: - Updates

  func afterUpdate() {
    let rtl = root.effectiveUserInterfaceLayoutDirection == .rightToLeft
    let opensRight = (side == .end) != rtl
    if right != opensRight {
      right = opensRight
      try? onEdge?.callSync(opensRight)
    }
    root.scrim.backgroundColor = scrimColor.map { UIColor(rgba: UInt32($0)) } ?? .clear
    root.panelLayer.accessibilityLabel = label
    pan.isEnabled = mode == .modal && (swipeToOpen || swipeToClose)
    scrimTap.isEnabled = mode == .modal

    let wanted = mode == .permanent || open
    let first = appliedOpen == nil
    let changed = appliedOpen != wanted || appliedRevision != revision
    appliedOpen = wanted
    appliedRevision = revision
    guard !dragging else { return }
    if first || root.window == nil {
      target = wanted
      spring.set(wanted ? 1 : 0)
      updateAccessibility()
      return
    }
    if target != wanted {
      move(to: wanted, velocity: nil, fromGesture: false)
    } else if changed, !spring.isRunning, spring.value != (wanted ? 1 : 0) {
      move(to: wanted, velocity: nil, fromGesture: false)
    }
  }

  private func move(to open: Bool, velocity: CGFloat?, fromGesture: Bool) {
    target = open
    updateAccessibility()
    let end: CGFloat = open ? 1 : 0
    if mode == .dismissible, !fromGesture {
      animateLayout(to: end)
      return
    }
    fading = motion.reduced && !fromGesture
    if root.window == nil {
      spring.set(end)
      return
    }
    if fading {
      spring.animate(to: end, duration: max(motion.exitDuration, 0.15), dampingRatio: 1)
    } else if open {
      spring.animate(to: end, duration: motion.enterDuration, dampingRatio: motion.enterDampingRatio, velocity: velocity)
    } else {
      spring.animate(to: end, duration: motion.exitDuration, dampingRatio: 1, velocity: velocity)
    }
  }

  /// A dismissible panel resizes the content: solve the screen's layout again inside one spring
  /// so the content, the panel and everything that moves with them animate together.
  private func animateLayout(to end: CGFloat) {
    spring.stop()
    fading = false
    let node = layoutNode.ref
    var layoutRoot = node
    while let parent = NLParent(layoutRoot), parent != NLNullNode() { layoutRoot = parent }
    let apply = { [self] in
      let frame = NLGetFrame(layoutRoot)
      NLSolve(layoutRoot, frame.width, frame.height)
      NLApplyLayout(layoutRoot)
      spring.set(end)
    }
    guard root.window != nil, !motion.reduced else {
      apply()
      return
    }
    UIView.animate(
      withDuration: end > 0 ? motion.enterDuration : motion.exitDuration, delay: 0,
      usingSpringWithDamping: end > 0 ? CGFloat(motion.enterDampingRatio) : 1, initialSpringVelocity: 0,
      options: [.beginFromCurrentState, .allowUserInteraction], animations: apply
    )
  }

  private func request(_ open: Bool, reason: String) {
    try? onOpenRequest?.callSync(open, reason)
  }

  // MARK: - Rendering

  private var panelWidth: CGFloat { root.panelLayer.panel?.frame.width ?? 0 }

  /// Progress 0 is closed, 1 open. The panel slides from its edge; the scrim only fades.
  private func render() {
    let progress = spring.value
    let shown = min(max(progress, 0), 1)
    let width = panelWidth
    let opensRight = right ?? false
    let panelX = root.panelLayer.panel?.frame.minX ?? 0
    let rest = (opensRight ? root.bounds.width - width : 0) - panelX
    let away = opensRight ? width + 24 : -(width + 24)
    let visible = shown > 0.001 || dragging
    root.panelLayer.isHidden = !visible
    if fading {
      root.panelLayer.transform = CGAffineTransform(translationX: rest, y: 0)
      root.panelLayer.alpha = shown
    } else {
      // A spring may overshoot past open; the panel stays at its edge instead of leaving a gap.
      root.panelLayer.transform = CGAffineTransform(translationX: rest + (1 - min(progress, 1)) * away, y: 0)
      root.panelLayer.alpha = 1
    }
    let modal = mode == .modal
    root.scrim.isHidden = !modal || !visible
    root.scrim.alpha = modal ? shown : 0
    if modal, let panel = root.panelLayer.panel {
      root.panelLayer.layer.shadowColor = UIColor.black.cgColor
      root.panelLayer.layer.shadowOpacity = Float(0.18 * shown)
      root.panelLayer.layer.shadowRadius = 16
      root.panelLayer.layer.shadowOffset = .zero
      root.panelLayer.layer.shadowPath = UIBezierPath(rect: panel.frame).cgPath
    } else {
      root.panelLayer.layer.shadowOpacity = 0
    }
  }

  // MARK: - Accessibility

  private func updateAccessibility() {
    let modal = mode == .modal && target
    root.panelLayer.accessibilityViewIsModal = modal
    root.contentLayer.accessibilityElementsHidden = modal
    guard modal != modalShown else { return }
    modalShown = modal
    guard root.window != nil else { return }
    if modal {
      previousFocus = UIAccessibility.focusedElement(using: .notificationVoiceOver) as AnyObject?
      root.window?.endEditing(true)
      root.panelLayer.becomeFirstResponder()
      UIAccessibility.post(notification: .screenChanged, argument: root.panelLayer.panel)
    } else {
      root.panelLayer.resignFirstResponder()
      UIAccessibility.post(notification: .screenChanged, argument: previousFocus)
      previousFocus = nil
    }
  }

  // MARK: - Gestures

  /// An edge swipe on the leading edge of a pushed screen belongs to the navigation back swipe:
  /// the drawer's pan waits for it to fail, which it does at once on a root screen.
  private func attachToNavigation() {
    var responder: UIResponder? = root
    while let next = responder?.next, !(next is UIViewController) { responder = next }
    let controller = responder?.next as? UIViewController
    guard let back = controller?.navigationController?.interactivePopGestureRecognizer,
          back !== backSwipe else { return }
    backSwipe = back
    pan.require(toFail: back)
  }

  private func shouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard recognizer === pan, mode == .modal, let panel = root.panelLayer.panel else { return false }
    let velocity = pan.velocity(in: root)
    guard abs(velocity.x) > abs(velocity.y) else { return false }
    let opensRight = right ?? false
    let towardOpen = opensRight ? velocity.x < 0 : velocity.x > 0
    let location = pan.location(in: root)
    if target {
      // Close from anywhere on the panel or the scrim, toward the panel's edge.
      return swipeToClose && !towardOpen && (panel.frame.width > 0)
    }
    guard swipeToOpen, towardOpen else { return false }
    let edge = CGFloat(edgeWidth)
    return opensRight ? location.x >= root.bounds.width - edge : location.x <= edge
  }

  @objc private func panned(_ recognizer: UIPanGestureRecognizer) {
    let width = max(panelWidth, 1)
    let direction: CGFloat = (right ?? false) ? -1 : 1
    switch recognizer.state {
    case .began:
      dragging = true
      fading = false
      dragStart = min(max(spring.value, 0), 1)
      spring.set(dragStart)
    case .changed:
      let moved = recognizer.translation(in: root).x * direction / width
      spring.set(min(max(dragStart + moved, 0), 1))
    case .ended, .cancelled, .failed:
      dragging = false
      let velocity = recognizer.velocity(in: root).x * direction / width
      // Project where a flick would come to rest, so a quick short swipe still commits.
      let projected = spring.value + velocity * 0.18
      let open = recognizer.state == .ended ? projected > 0.5 : dragStart > 0.5
      let wasOpen = target
      move(to: open, velocity: velocity, fromGesture: true)
      if open != wasOpen || open != (appliedOpen ?? false) { request(open, reason: "swipe") }
    default:
      break
    }
  }

  @objc private func scrimPressed() {
    guard dismissOnScrimPress, target, mode == .modal else { return }
    request(false, reason: "overlay")
  }

  private final class DrawerGestureDelegate: NSObject, UIGestureRecognizerDelegate {
    var shouldBegin: ((UIGestureRecognizer) -> Bool)?

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
      shouldBegin?(gestureRecognizer) ?? false
    }
  }
}
