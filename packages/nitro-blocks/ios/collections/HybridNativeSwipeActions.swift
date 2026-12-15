internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Coordinates open swipe rows per group on the main thread so at most one row is open at a time.
private final class SwipeActionsCoordinator {
  static let shared = SwipeActionsCoordinator()

  private final class WeakBox {
    weak var value: SwipeActionsContainer?
    init(_ value: SwipeActionsContainer) { self.value = value }
  }

  private var openByGroup: [String: WeakBox] = [:]

  func willOpen(_ row: SwipeActionsContainer, groupId: String) {
    let key = groupId.isEmpty ? "default" : groupId
    if let existing = openByGroup[key]?.value, existing !== row {
      existing.closeFromCoordinator()
    }
    openByGroup[key] = WeakBox(row)
    pruneDead()
  }

  func didClose(_ row: SwipeActionsContainer, groupId: String) {
    let key = groupId.isEmpty ? "default" : groupId
    if openByGroup[key]?.value === row {
      openByGroup.removeValue(forKey: key)
    }
  }

  private func pruneDead() {
    openByGroup = openByGroup.filter { $0.value.value != nil }
  }
}

/// One native swipe action button rendered inside the leading or trailing tray.
private final class SwipeActionButton: UIControl {
  let descriptor: NativeSwipeAction
  private let stack = UIStackView()
  private let iconView = UIImageView()
  private let titleLabel = UILabel()
  var onPress: (() -> Void)?

  init(descriptor: NativeSwipeAction, fontSize: CGFloat) {
    self.descriptor = descriptor
    super.init(frame: .zero)
    backgroundColor = UIColor(rgba: UInt32(descriptor.backgroundColor))
    let fg = UIColor(rgba: UInt32(descriptor.foregroundColor))

    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 4
    stack.isUserInteractionEnabled = false
    stack.translatesAutoresizingMaskIntoConstraints = false

    if let symbol = descriptor.icon, !symbol.isEmpty,
       let image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: max(16, fontSize + 4), weight: .semibold)) {
      iconView.image = image
      iconView.tintColor = fg
      iconView.contentMode = .scaleAspectFit
      stack.addArrangedSubview(iconView)
    }

    titleLabel.text = descriptor.label
    titleLabel.textColor = fg
    titleLabel.font = .systemFont(ofSize: max(11, fontSize), weight: .semibold)
    titleLabel.numberOfLines = 1
    titleLabel.lineBreakMode = .byTruncatingTail
    titleLabel.textAlignment = .center
    stack.addArrangedSubview(titleLabel)

    addSubview(stack)
    NSLayoutConstraint.activate([
      stack.centerYAnchor.constraint(equalTo: centerYAnchor),
      stack.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 6),
      stack.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -6),
      stack.centerXAnchor.constraint(equalTo: centerXAnchor),
    ])

    isAccessibilityElement = true
    accessibilityLabel = descriptor.label
    accessibilityTraits = .button

    addTarget(self, action: #selector(handleTap), for: .touchUpInside)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SwipeActionButton is created in code.")
  }

  override var isHighlighted: Bool {
    didSet {
      guard isHighlighted != oldValue else { return }
      alpha = isHighlighted ? 0.78 : 1
    }
  }

  @objc private func handleTap() {
    onPress?()
  }
}

/// Native swipeable row container: holds leading/trailing action trays behind `contentContainer`.
final class SwipeActionsContainer: UIView, UIGestureRecognizerDelegate {
  let contentContainer = UIView(frame: .zero)
  private let leadingTray = UIView(frame: .zero)
  private let trailingTray = UIView(frame: .zero)

  private var leadingButtons: [SwipeActionButton] = []
  private var trailingButtons: [SwipeActionButton] = []
  private lazy var leadingOverflow = makeOverflowButton(edge: .leading)
  private lazy var trailingOverflow = makeOverflowButton(edge: .trailing)

  var overflowLabel = "More actions" {
    didSet {
      leadingOverflow.accessibilityLabel = overflowLabel
      trailingOverflow.accessibilityLabel = overflowLabel
    }
  }

  var groupId = "default"
  var leadingActions: [NativeSwipeAction] = [] { didSet { rebuildTrays() } }
  var trailingActions: [NativeSwipeAction] = [] { didSet { rebuildTrays() } }
  var actionWidth: CGFloat = 76 { didSet { refreshTrayGeometry() } }
  var labelFontSize: CGFloat = 13 { didSet { rebuildTrays() } }
  var fullSwipeLeading = true
  var fullSwipeTrailing = true
  var fullSwipeThreshold: CGFloat = 0.55
  var closeOnScroll = true
  var disabled = false {
    didSet {
      panRecognizer.isEnabled = !disabled && !isCollapsed
      if disabled && openEdge != .none {
        setOpenEdge(.none, animated: !reducedMotion, notify: false, fromUser: false)
      }
      updateCustomAccessibilityActions()
    }
  }
  var reducedMotion = false
  var springDuration: TimeInterval = 0.3
  var springDampingRatio: CGFloat = 0.86
  var collapseDuration: TimeInterval = 0.25

  var onOpenChange: ((SwipeEdge, Bool) -> Void)?
  var onAction: ((String, String, SwipeEdge) -> Void)?
  var onCollapseComplete: ((String) -> Void)?
  var onRequestCollapseLayout: ((TimeInterval, @escaping () -> Void) -> Void)?
  var onRequestResetLayout: (() -> Void)?

  private(set) var openEdge: SwipeEdge = .none
  private var settleGeneration = 0
  private var currentOffset: CGFloat = 0
  private var laidOutWidth: CGFloat = 0
  private var dragStartOffset: CGFloat = 0
  private var activeDragEdge: SwipeEdge = .none
  private var fullSwipeArmed = false
  private var isDragging = false
  private var isCollapsed = false

  private let panRecognizer = UIPanGestureRecognizer()
  private let closeTapRecognizer = UITapGestureRecognizer()
  private let thresholdHaptic = UIImpactFeedbackGenerator(style: .medium)
  private let disarmHaptic = UIImpactFeedbackGenerator(style: .light)

  private weak var observedScrollView: UIScrollView?
  private var scrollObservation: NSKeyValueObservation?
  private var scrollOffsetAtOpen: CGPoint = .zero

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    isAccessibilityElement = false

    leadingTray.clipsToBounds = true
    leadingTray.isHidden = true
    leadingTray.accessibilityElementsHidden = true
    addSubview(leadingTray)

    trailingTray.clipsToBounds = true
    trailingTray.isHidden = true
    trailingTray.accessibilityElementsHidden = true
    addSubview(trailingTray)

    contentContainer.backgroundColor = .clear
    addSubview(contentContainer)

    panRecognizer.addTarget(self, action: #selector(handlePan(_:)))
    panRecognizer.delegate = self
    panRecognizer.cancelsTouchesInView = true
    addGestureRecognizer(panRecognizer)

    closeTapRecognizer.addTarget(self, action: #selector(handleCloseTap))
    closeTapRecognizer.isEnabled = false
    closeTapRecognizer.cancelsTouchesInView = true
    contentContainer.addGestureRecognizer(closeTapRecognizer)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SwipeActionsContainer is created in code.")
  }

  deinit {
    scrollObservation?.invalidate()
    SwipeActionsCoordinator.shared.didClose(self, groupId: groupId)
  }

  private var isRTL: Bool {
    effectiveUserInterfaceLayoutDirection == .rightToLeft
  }

  private func directionSign(for edge: SwipeEdge) -> CGFloat {
    switch edge {
    case .leading: isRTL ? -1 : 1
    case .trailing: isRTL ? 1 : -1
    case .none: 0
    }
  }

  private func edge(forOffset offset: CGFloat) -> SwipeEdge {
    if offset == 0 { return .none }
    if isRTL {
      return offset < 0 ? .leading : .trailing
    }
    return offset > 0 ? .leading : .trailing
  }

  private func actions(for edge: SwipeEdge) -> [NativeSwipeAction] {
    switch edge {
    case .leading: leadingActions
    case .trailing: trailingActions
    case .none: []
    }
  }

  private struct SwipeActionSlotPlan {
    var visibleCount: Int
    var trayWidth: CGFloat
    var slotWidth: CGFloat
  }

  /// Mirrors planSwipeActionSlots. Visible tiles stay at least 44 pt unless the row itself is narrower.
  private func planSwipeActionSlots(actionCount: Int, rowWidth: CGFloat) -> SwipeActionSlotPlan {
    guard actionCount > 0, rowWidth > 0 else {
      return SwipeActionSlotPlan(visibleCount: 0, trayWidth: 0, slotWidth: 0)
    }
    let minimum: CGFloat = 44
    let extent = max(minimum, actionWidth)
    let cap = rowWidth * 0.82
    let preferred = CGFloat(actionCount) * extent
    if preferred <= cap {
      return SwipeActionSlotPlan(visibleCount: actionCount, trayWidth: preferred, slotWidth: extent)
    }
    let fitted = max(1, Int(floor(rowWidth / minimum)))
    let visibleCount = min(actionCount, fitted)
    let minimumTray = CGFloat(visibleCount) * minimum
    let trayWidth = min(rowWidth, max(minimumTray, min(cap, rowWidth)))
    return SwipeActionSlotPlan(
      visibleCount: visibleCount,
      trayWidth: trayWidth,
      slotWidth: trayWidth / CGFloat(visibleCount)
    )
  }

  private func trayWidth(for edge: SwipeEdge) -> CGFloat {
    planSwipeActionSlots(actionCount: actions(for: edge).count, rowWidth: bounds.width).trayWidth
  }

  private func fullSwipeEnabled(for edge: SwipeEdge) -> Bool {
    switch edge {
    case .leading: fullSwipeLeading && !leadingActions.isEmpty
    case .trailing: fullSwipeTrailing && !trailingActions.isEmpty
    case .none: false
    }
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    if newWindow == nil {
      detachScrollObserver()
      SwipeActionsCoordinator.shared.didClose(self, groupId: groupId)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      attachScrollObserverIfNeeded()
      refreshFocusedAccessibilityActions()
    } else {
      detachScrollObserver()
      clearStampedAccessibilityActions()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    contentContainer.bounds = CGRect(origin: .zero, size: bounds.size)
    contentContainer.center = CGPoint(x: bounds.midX, y: bounds.midY)
    contentContainer.transform = CGAffineTransform(translationX: currentOffset, y: 0)
    if laidOutWidth != bounds.width {
      laidOutWidth = bounds.width
      refreshTrayGeometry()
    } else {
      layoutTrays()
    }
  }

  private func refreshTrayGeometry() {
    if openEdge != .none && !isDragging && !isCollapsed {
      setOpenEdge(openEdge, animated: false, notify: false, fromUser: false)
    } else {
      layoutTrays()
    }
  }

  // MARK: - Scroll observation

  private func attachScrollObserverIfNeeded() {
    detachScrollObserver()
    var ancestor = superview
    while let current = ancestor {
      if let scroll = current as? UIScrollView {
        observedScrollView = scroll
        scrollObservation = scroll.observe(\.contentOffset, options: [.new]) { [weak self] scroll, _ in
          guard let self, self.closeOnScroll, self.openEdge != .none, !self.isDragging else { return }
          let dx = scroll.contentOffset.x - self.scrollOffsetAtOpen.x
          let dy = scroll.contentOffset.y - self.scrollOffsetAtOpen.y
          if hypot(dx, dy) > 2 {
            self.setOpenEdge(.none, animated: !self.reducedMotion, notify: true, fromUser: false)
          }
        }
        return
      }
      ancestor = current.superview
    }
  }

  private func detachScrollObserver() {
    scrollObservation?.invalidate()
    scrollObservation = nil
    observedScrollView = nil
  }

  // MARK: - Trays & Accessibility

  private func rebuildTrays() {
    leadingButtons.forEach { $0.removeFromSuperview() }
    trailingButtons.forEach { $0.removeFromSuperview() }

    leadingButtons = leadingActions.map { action in
      let button = SwipeActionButton(descriptor: action, fontSize: labelFontSize)
      button.onPress = { [weak self] in self?.invokeAction(action, trigger: "tap", edge: .leading) }
      leadingTray.addSubview(button)
      return button
    }
    trailingButtons = trailingActions.map { action in
      let button = SwipeActionButton(descriptor: action, fontSize: labelFontSize)
      button.onPress = { [weak self] in self?.invokeAction(action, trigger: "tap", edge: .trailing) }
      trailingTray.addSubview(button)
      return button
    }

    for (button, action) in [(leadingOverflow, leadingActions.first), (trailingOverflow, trailingActions.first)] {
      if let action {
        button.backgroundColor = UIColor(rgba: UInt32(action.backgroundColor))
        button.tintColor = UIColor(rgba: UInt32(action.foregroundColor))
      }
    }
    updateCustomAccessibilityActions()
    refreshTrayGeometry()
  }

  private func makeOverflowButton(edge: SwipeEdge) -> UIButton {
    let button = UIButton(type: .system)
    button.setImage(UIImage(systemName: "ellipsis"), for: .normal)
    button.showsMenuAsPrimaryAction = true
    button.accessibilityLabel = overflowLabel
    button.isHidden = true
    button.menu = UIMenu(children: [UIDeferredMenuElement.uncached { [weak self] complete in
      guard let self, self.openEdge == edge, !self.disabled, !self.isCollapsed else {
        complete([])
        return
      }
      let actions = self.actions(for: edge)
      let visible = self.planSwipeActionSlots(actionCount: actions.count, rowWidth: self.bounds.width).visibleCount
      complete(actions.dropFirst(max(0, visible - 1)).map { action in
        UIAction(title: action.label, attributes: action.destructive ? .destructive : []) { [weak self] _ in
          guard let self, self.openEdge == edge,
                let current = self.actions(for: edge).first(where: { $0.id == action.id }) else { return }
          self.invokeAction(current, trigger: "tap", edge: edge)
        }
      })
    }])
    (edge == .leading ? leadingTray : trailingTray).addSubview(button)
    return button
  }

  private struct AccessibilityStamp {
    weak var host: NSObject?
    let actions: [UIAccessibilityCustomAction]
    let hadActions: Bool
  }

  private var accessibilityStamps: [AccessibilityStamp] = []
  private var promotedContentContainer = false
  private var stampingAccessibility = false

  func updateCustomAccessibilityActions() {
    isAccessibilityElement = false
    refreshFocusedAccessibilityActions()
  }

  private func customAccessibilityActions() -> [UIAccessibilityCustomAction]? {
    guard !disabled, !isCollapsed else { return nil }
    var custom: [UIAccessibilityCustomAction] = []
    for action in leadingActions {
      custom.append(UIAccessibilityCustomAction(name: action.label) { [weak self] _ in
        guard let self, !self.disabled, self.window != nil else { return false }
        self.invokeAction(action, trigger: "accessibility", edge: .leading)
        return true
      })
    }
    for action in trailingActions {
      custom.append(UIAccessibilityCustomAction(name: action.label) { [weak self] _ in
        guard let self, !self.disabled, self.window != nil else { return false }
        self.invokeAction(action, trigger: "accessibility", edge: .trailing)
        return true
      })
    }
    return custom.isEmpty ? nil : custom
  }

  private func clearStampedAccessibilityActions() {
    for stamp in accessibilityStamps {
      guard let host = stamp.host, let actions = host.accessibilityCustomActions else { continue }
      let remaining = actions.filter { action in !stamp.actions.contains { $0 === action } }
      host.accessibilityCustomActions = remaining.isEmpty && !stamp.hadActions ? nil : remaining
    }
    accessibilityStamps.removeAll()
    if promotedContentContainer {
      contentContainer.isAccessibilityElement = false
      contentContainer.accessibilityLabel = nil
      promotedContentContainer = false
    }
  }

  /// Combine swipe actions with the actions owned by the elements VoiceOver actually focuses.
  private func refreshFocusedAccessibilityActions() {
    guard !stampingAccessibility else { return }
    stampingAccessibility = true
    defer { stampingAccessibility = false }
    clearStampedAccessibilityActions()
    guard window != nil, let actions = customAccessibilityActions() else { return }

    var hosts = focusedContentElements()
    if hosts.isEmpty {
      contentContainer.isAccessibilityElement = true
      contentContainer.accessibilityLabel = accessibilityLabel
      promotedContentContainer = true
      hosts = [contentContainer]
    }
    for host in hosts {
      let existing = host.accessibilityCustomActions
      host.accessibilityCustomActions = (existing ?? []) + actions
      accessibilityStamps.append(.init(host: host, actions: actions, hadActions: existing != nil))
    }
  }

  private func focusedContentElements() -> [NSObject] {
    var found: [NSObject] = []
    var visited = Set<ObjectIdentifier>()
    func walk(_ item: Any) {
      guard let element = item as? NSObject,
            visited.insert(ObjectIdentifier(element)).inserted,
            !element.accessibilityElementsHidden else { return }
      if let view = element as? UIView, view.isHidden || view.alpha <= 0.01 { return }
      if element.isAccessibilityElement {
        found.append(element)
      } else if let elements = element.accessibilityElements {
        elements.forEach(walk)
      } else {
        let count = element.accessibilityElementCount()
        if count > 0 && count != NSNotFound {
          for index in 0..<count {
            if let child = element.accessibilityElement(at: index) { walk(child) }
          }
        } else if let view = element as? UIView {
          view.subviews.forEach(walk)
        }
      }
    }
    walk(contentContainer)
    return found
  }

  override func accessibilityElementCount() -> Int {
    refreshFocusedAccessibilityActions()
    return super.accessibilityElementCount()
  }

  override func accessibilityElement(at index: Int) -> Any? {
    refreshFocusedAccessibilityActions()
    return super.accessibilityElement(at: index)
  }

  override func index(ofAccessibilityElement element: Any) -> Int {
    refreshFocusedAccessibilityActions()
    return super.index(ofAccessibilityElement: element)
  }

  private func layoutTrays() {
    let w = bounds.width
    let h = bounds.height
    guard w > 0, h > 0 else { return }

    let active = edge(forOffset: currentOffset)
    let revealed = abs(currentOffset)

    let showLeading = active == .leading && !leadingButtons.isEmpty && revealed > 0.5
    let showTrailing = active == .trailing && !trailingButtons.isEmpty && revealed > 0.5

    leadingTray.isHidden = !showLeading
    leadingTray.accessibilityElementsHidden = !(openEdge == .leading && !leadingButtons.isEmpty)

    trailingTray.isHidden = !showTrailing
    trailingTray.accessibilityElementsHidden = !(openEdge == .trailing && !trailingButtons.isEmpty)

    if showLeading {
      let trayX = isRTL ? w - revealed : 0
      leadingTray.frame = CGRect(x: trayX, y: 0, width: revealed, height: h)
      layoutButtons(leadingButtons, in: leadingTray.bounds, edge: .leading, armed: fullSwipeArmed && activeDragEdge == .leading)
    }
    if showTrailing {
      let trayX = isRTL ? 0 : w - revealed
      trailingTray.frame = CGRect(x: trayX, y: 0, width: revealed, height: h)
      layoutButtons(trailingButtons, in: trailingTray.bounds, edge: .trailing, armed: fullSwipeArmed && activeDragEdge == .trailing)
    }
  }

  private func layoutButtons(_ buttons: [SwipeActionButton], in rect: CGRect, edge: SwipeEdge, armed: Bool) {
    let count = buttons.count
    guard count > 0, rect.width > 0 else { return }
    let plan = planSwipeActionSlots(actionCount: count, rowWidth: bounds.width)
    let visible = max(plan.visibleCount, 1)
    let overflow = edge == .leading ? leadingOverflow : trailingOverflow
    let hasOverflow = count > visible
    let directCount = hasOverflow ? visible - 1 : visible
    overflow.isHidden = armed || !hasOverflow

    if armed {
      // First action fills the entire revealed width when full-swipe is armed.
      for (index, button) in buttons.enumerated() {
        if index == 0 {
          button.frame = rect
          button.alpha = 1
          button.isAccessibilityElement = true
          button.superview?.bringSubviewToFront(button)
        } else {
          button.alpha = 0
          button.isAccessibilityElement = false
        }
      }
      return
    }

    // Slots stay at the planned width and clip inside the revealed tray.
    let slotWidth = plan.slotWidth > 0 ? plan.slotWidth : rect.width / CGFloat(visible)
    let anchorOnRight = (edge == .trailing && !isRTL) || (edge == .leading && isRTL)
    func slotFrame(_ index: Int) -> CGRect {
      let slot = anchorOnRight ? visible - 1 - index : index
      return CGRect(x: CGFloat(slot) * slotWidth, y: 0, width: slotWidth, height: rect.height)
    }
    if hasOverflow {
      overflow.frame = slotFrame(directCount)
    }
    for (index, button) in buttons.enumerated() {
      if index >= directCount {
        button.alpha = 0
        button.isAccessibilityElement = false
        button.frame = .zero
        continue
      }
      button.frame = slotFrame(index)
      button.alpha = 1
      button.isAccessibilityElement = true
    }
  }

  // MARK: - Gesture Handling

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === panRecognizer else { return true }
    guard !disabled, !isCollapsed else { return false }
    let velocity = panRecognizer.velocity(in: self)
    guard abs(velocity.x) > abs(velocity.y) * 1.15 else { return false }
    if openEdge != .none { return true }
    let intended = edge(forOffset: velocity.x)
    return !actions(for: intended).isEmpty
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    false
  }

  @objc private func handleCloseTap() {
    guard openEdge != .none else { return }
    setOpenEdge(.none, animated: !reducedMotion, notify: true, fromUser: true)
  }

  @objc private func handlePan(_ recognizer: UIPanGestureRecognizer) {
    let translation = recognizer.translation(in: self).x
    let velocity = recognizer.velocity(in: self).x

    switch recognizer.state {
    case .began:
      isDragging = true
      dragStartOffset = currentOffset
      activeDragEdge = openEdge
      fullSwipeArmed = false
      contentContainer.layer.removeAllAnimations()
      thresholdHaptic.prepare()
      disarmHaptic.prepare()
      SwipeActionsCoordinator.shared.willOpen(self, groupId: groupId)

    case .changed:
      let raw = dragStartOffset + translation
      let targetEdge = edge(forOffset: raw)
      let hasActions = !actions(for: targetEdge).isEmpty

      let displayed: CGFloat
      if !hasActions {
        let sign: CGFloat = raw >= 0 ? 1 : -1
        displayed = sign * min(rubberBand(abs(raw), dimension: 28), 18)
        updateFullSwipeArmed(false, edge: .none)
      } else {
        activeDragEdge = targetEdge
        let tray = trayWidth(for: targetEdge)
        let absRaw = abs(raw)
        let sign = directionSign(for: targetEdge)

        if absRaw <= tray {
          displayed = sign * absRaw
          updateFullSwipeArmed(false, edge: targetEdge)
        } else {
          let overshoot = absRaw - tray
          let limit = max(bounds.width - tray, 60)
          displayed = sign * (tray + rubberBand(overshoot, dimension: limit))

          let triggerDistance = max(tray + 44, bounds.width * fullSwipeThreshold)
          let shouldArm = fullSwipeEnabled(for: targetEdge) && absRaw >= triggerDistance
          updateFullSwipeArmed(shouldArm, edge: targetEdge)
        }
      }
      applyOffset(displayed)

    case .ended, .cancelled:
      isDragging = false
      let cancelled = recognizer.state == .cancelled

      if !cancelled && fullSwipeArmed, let primary = actions(for: activeDragEdge).first {
        let edge = activeDragEdge
        fullSwipeArmed = false
        finishFullSwipe(primary, edge: edge)
        return
      }

      fullSwipeArmed = false
      let targetEdge = settleEdge(velocity: cancelled ? 0 : velocity)
      setOpenEdge(targetEdge, animated: !reducedMotion, notify: true, fromUser: true, velocity: cancelled ? 0 : velocity)

    default:
      break
    }
  }

  private func updateFullSwipeArmed(_ next: Bool, edge: SwipeEdge) {
    guard next != fullSwipeArmed else { return }
    fullSwipeArmed = next
    if next {
      thresholdHaptic.impactOccurred()
      thresholdHaptic.prepare()
    } else {
      disarmHaptic.impactOccurred()
      disarmHaptic.prepare()
    }
    if reducedMotion {
      layoutTrays()
    } else {
      UIView.animate(
        withDuration: 0.22,
        delay: 0,
        usingSpringWithDamping: 0.86,
        initialSpringVelocity: 0,
        options: [.beginFromCurrentState, .allowUserInteraction]
      ) {
        self.layoutTrays()
      }
    }
  }

  private func settleEdge(velocity: CGFloat) -> SwipeEdge {
    let projected = currentOffset + velocity * 0.14
    let candidate = edge(forOffset: projected)
    let tray = trayWidth(for: candidate)
    guard tray > 0 else { return .none }
    let sign = directionSign(for: candidate)
    let directionalVelocity = velocity * sign
    if abs(currentOffset) >= tray * 0.42 || (abs(currentOffset) > 16 && directionalVelocity > 320) {
      return candidate
    }
    return .none
  }

  private func rubberBand(_ overshoot: CGFloat, dimension: CGFloat) -> CGFloat {
    guard overshoot > 0, dimension > 0 else { return 0 }
    let constant: CGFloat = 0.55
    return (1 - (1 / ((overshoot * constant / dimension) + 1))) * dimension
  }

  private func applyOffset(_ offset: CGFloat) {
    currentOffset = offset
    contentContainer.transform = CGAffineTransform(translationX: offset, y: 0)
    layoutTrays()
  }

  // MARK: - Open / Close / Collapse

  func closeFromCoordinator() {
    guard openEdge != .none || currentOffset != 0 else { return }
    setOpenEdge(.none, animated: !reducedMotion, notify: true, fromUser: false)
  }

  func setOpenEdge(
    _ edge: SwipeEdge,
    animated: Bool,
    notify: Bool,
    fromUser: Bool,
    velocity: CGFloat = 0
  ) {
    settleGeneration &+= 1
    let resolved: SwipeEdge = actions(for: edge).isEmpty ? .none : edge
    let targetOffset = resolved == .none ? 0 : directionSign(for: resolved) * trayWidth(for: resolved)
    let changed = openEdge != resolved
    openEdge = resolved
    closeTapRecognizer.isEnabled = resolved != .none

    if resolved != .none {
      SwipeActionsCoordinator.shared.willOpen(self, groupId: groupId)
      if let scroll = observedScrollView {
        scrollOffsetAtOpen = scroll.contentOffset
      }
    } else {
      SwipeActionsCoordinator.shared.didClose(self, groupId: groupId)
    }

    let distance = abs(targetOffset - currentOffset)
    let initialVelocity = distance > 1 ? min(abs(velocity) / distance, 8) : 0

    if animated && !reducedMotion && springDuration > 0 {
      UIView.animate(
        withDuration: springDuration,
        delay: 0,
        usingSpringWithDamping: springDampingRatio,
        initialSpringVelocity: initialVelocity,
        options: [.beginFromCurrentState, .allowUserInteraction]
      ) {
        self.applyOffset(targetOffset)
      }
    } else {
      applyOffset(targetOffset)
    }

    if notify && changed {
      onOpenChange?(resolved, fromUser)
    }
  }

  private func invokeAction(_ action: NativeSwipeAction, trigger: String, edge: SwipeEdge) {
    guard !disabled, !isCollapsed else { return }
    // Let JS own preventDefault() gating; JS immediately calls collapse() or setOpenEdge on accept.
    onAction?(action.id, trigger, edge)
  }

  /// After an accepted full swipe, settle on the open tray when JS neither closed nor collapsed the row.
  private func finishFullSwipe(_ action: NativeSwipeAction, edge: SwipeEdge) {
    let generation = settleGeneration
    invokeAction(action, trigger: "full-swipe", edge: edge)
    if !isCollapsed && settleGeneration == generation {
      setOpenEdge(edge, animated: !reducedMotion, notify: true, fromUser: true)
    }
  }

  func runCollapse(actionId: String, edge: SwipeEdge? = nil) {
    guard !isCollapsed else { return }
    isCollapsed = true
    panRecognizer.isEnabled = false
    closeTapRecognizer.isEnabled = false
    SwipeActionsCoordinator.shared.didClose(self, groupId: groupId)
    updateCustomAccessibilityActions()

    let slideEdge = edge ?? (openEdge != .none ? openEdge : .trailing)
    let duration = reducedMotion ? 0 : collapseDuration
    let finish = { [weak self] in
      guard let self else { return }
      self.onCollapseComplete?(actionId)
    }

    if duration <= 0 {
      alpha = 0
      applyOffset(0)
      if let collapseLayout = onRequestCollapseLayout {
        collapseLayout(0, finish)
      } else {
        finish()
      }
      return
    }

    let exitOffset = directionSign(for: slideEdge) * max(bounds.width, 1)
    UIView.animate(
      withDuration: min(0.16, duration * 0.65),
      delay: 0,
      options: [.curveEaseOut, .beginFromCurrentState]
    ) {
      self.applyOffset(exitOffset)
      self.alpha = 0
    } completion: { [weak self] _ in
      guard let self else { return }
      if let collapseLayout = self.onRequestCollapseLayout {
        collapseLayout(duration, finish)
      } else {
        finish()
      }
    }
  }

  func resetCollapse() {
    isCollapsed = false
    alpha = 1
    panRecognizer.isEnabled = !disabled
    onRequestResetLayout?()
    setOpenEdge(.none, animated: false, notify: false, fromUser: false)
    updateCustomAccessibilityActions()
  }
}

final class HybridNativeSwipeActions: HybridNativeSwipeActionsSpec {
  typealias AllowedChildrenType = any View

  let view = SwipeActionsContainer(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" {
    didSet {
      view.accessibilityLabel = label.isEmpty ? nil : label
      view.updateCustomAccessibilityActions()
    }
  }
  var overflowLabel = "More actions" { didSet { view.overflowLabel = overflowLabel } }
  var groupId = "default" { didSet { view.groupId = groupId } }
  var leadingActions: [NativeSwipeAction] = [] { didSet { view.leadingActions = leadingActions } }
  var trailingActions: [NativeSwipeAction] = [] { didSet { view.trailingActions = trailingActions } }
  var actionWidth: Double = 76 { didSet { view.actionWidth = CGFloat(max(44, actionWidth)) } }
  var labelFontSize: Double = 13 { didSet { view.labelFontSize = CGFloat(max(11, labelFontSize)) } }
  var fullSwipeLeading = true { didSet { view.fullSwipeLeading = fullSwipeLeading } }
  var fullSwipeTrailing = true { didSet { view.fullSwipeTrailing = fullSwipeTrailing } }
  var fullSwipeThreshold: Double = 0.55 {
    didSet { view.fullSwipeThreshold = CGFloat(min(max(fullSwipeThreshold, 0.35), 0.9)) }
  }
  var closeOnScroll = true { didSet { view.closeOnScroll = closeOnScroll } }
  var disabled = false { didSet { view.disabled = disabled } }
  var reducedMotion = false { didSet { view.reducedMotion = reducedMotion } }
  var springDuration: Double = 0.3 { didSet { view.springDuration = max(0, springDuration) } }
  var springDampingRatio: Double = 0.86 {
    didSet { view.springDampingRatio = CGFloat(min(max(springDampingRatio, 0.5), 1)) }
  }
  var collapseDuration: Double = 0.25 { didSet { view.collapseDuration = max(0, collapseDuration) } }

  var onOpenChange: (any Callback<(SwipeEdge, Bool), Void>)?
  var onAction: (any Callback<(String, String, SwipeEdge), Void>)?
  var onCollapseComplete: (any Callback<String, Void>)?

  override init() throws {
    try super.init()
    view.onOpenChange = { [weak self] edge, fromUser in
      do { try self?.onOpenChange?.callSync((edge, fromUser)) }
      catch { UIErrorHandler.report(error) }
    }
    view.onAction = { [weak self] id, trigger, edge in
      do { try self?.onAction?.callSync((id, trigger, edge)) }
      catch { UIErrorHandler.report(error) }
    }
    view.onCollapseComplete = { [weak self] id in
      do { try self?.onCollapseComplete?.callSync(id) }
      catch { UIErrorHandler.report(error) }
    }
    view.onRequestCollapseLayout = { [weak self] duration, completion in
      self?.animateHeightCollapse(duration: duration, completion: completion)
    }
    view.onRequestResetLayout = { [weak self] in
      self?.restoreHeight()
    }
  }

  func appendChild(child: any HybridViewSpec) throws {
    view.contentContainer.addSubview(child.view)
    child.parentReference = self
    view.updateCustomAccessibilityActions()
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    guard child !== beforeChild else { return }
    view.contentContainer.insertSubview(child.view, belowSubview: beforeChild.view)
    child.parentReference = self
    view.updateCustomAccessibilityActions()
  }

  func removeChild(child: any HybridViewSpec) throws {
    child.view.removeFromSuperview()
    child.parentReference = nil
    view.updateCustomAccessibilityActions()
  }

  func setOpenEdge(edge: SwipeEdge, animated: Bool) {
    view.setOpenEdge(edge, animated: animated, notify: false, fromUser: false)
  }

  func collapse(actionId: String) {
    view.runCollapse(actionId: actionId)
  }

  func resetCollapse() {
    view.resetCollapse()
  }

  private func animateHeightCollapse(duration: TimeInterval, completion: @escaping () -> Void) {
    guard view.window != nil else {
      completion()
      return
    }
    // Inside a recycled collection cell, let the list own cell height removal after fade/slide.
    var ancestor = view.superview
    while let current = ancestor {
      if current is UICollectionViewCell {
        completion()
        return
      }
      ancestor = current.superview
    }

    let node = layoutNode.ref
    let root = Self.layoutRoot(of: node)
    NLSetHeight(node, 0, NLPoint)
    if duration <= 0 {
      Self.solve(root)
      completion()
      return
    }
    UIView.animate(
      withDuration: duration,
      delay: 0,
      options: [.curveEaseOut, .beginFromCurrentState]
    ) {
      Self.solve(root)
    } completion: { _ in
      completion()
    }
  }

  private func restoreHeight() {
    let node = layoutNode.ref
    let root = Self.layoutRoot(of: node)
    NLSetHeight(node, .nan, NLPoint)
    if view.window != nil {
      Self.solve(root)
    }
  }

  private static func layoutRoot(of node: NLNodeRef) -> NLNodeRef {
    var root = node
    while let parent = NLParent(root), parent != NLNullNode() {
      root = parent
    }
    return root
  }

  private static func solve(_ root: NLNodeRef) {
    let frame = NLGetFrame(root)
    NLSolve(root, frame.width, frame.height)
    NLApplyLayout(root)
  }
}
