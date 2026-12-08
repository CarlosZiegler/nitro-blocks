internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The hidden view the panel occupies in its React parent. It only reports window changes.
private final class FloatingPlaceholder: UIView {
  var changedWindow: (() -> Void)?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    changedWindow?()
  }
}

/// A window-sized layer above the app. It takes no touch outside the bubble: a press there reaches
/// the content below and is reported once, so the panel can close without swallowing the tap.
private final class FloatingOverlay: UIView {
  weak var bubble: FloatingBubble?
  var interactive = true
  var excluded: CGRect = .zero
  var onOutsidePress: (() -> Void)?
  private var lastEvent: TimeInterval = -1

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    if let bubble, interactive, bubble.frame.contains(point) || bubble.layer.presentation()?.frame.contains(point) == true {
      let local = convert(point, to: bubble)
      if let hit = bubble.hitTest(local, with: event) { return hit }
    }
    if let event, event.type == .touches, event.timestamp != lastEvent, !excluded.contains(point) {
      lastEvent = event.timestamp
      DispatchQueue.main.async { [weak self] in self?.onOutsidePress?() }
    }
    return nil
  }
}

/// The bubble: a fill, a border and an optional arrow drawn as one shape, with the content inset
/// away from the arrow.
private final class FloatingBubble: UIView {
  let shape = CAShapeLayer()
  var onEscape: (() -> Bool)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    layer.insertSublayer(shape, at: 0)
    accessibilityContainerType = .semanticGroup
  }

  required init?(coder: NSCoder) { nil }

  override func accessibilityPerformEscape() -> Bool { onEscape?() ?? false }
}

final class HybridNativeFloatingPanel: HybridNativeFloatingPanelSpec {
  typealias AllowedChildrenType = any View

  private let placeholder = FloatingPlaceholder()
  var view: UIView { placeholder }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var open = false
  var ready = false
  var anchor: (any HybridViewSpec)?
  var placement: FloatingSide = .bottom
  var flip = true
  var offset: Double = 4
  var margin: Double = 8
  var avoidKeyboard = true
  var arrowSize: Double = 0
  var fillColor: Double?
  var strokeColor: Double?
  var bubbleRadius: Double = 12
  var shadow = true
  var interactive = true
  var dismissOnOutsidePress = true
  var accessibilityHidden = false
  var label: String?
  var motion = FloatingMotion(enterDuration: 0.3, enterDampingRatio: 0.86, exitDuration: 0.2, scale: 0.96, travel: 4, reduced: false)
  var onGeometry: (any Callback<FloatingGeometry, Void>)?
  var onDismiss: (any Callback<String, Void>)?
  var onSettled: (any Callback<Bool, Void>)?

  private let content = UIView()
  private let overlay = FloatingOverlay()
  private let bubble = FloatingBubble()
  private let spring = KitSpring()
  private var attached = false
  private var leaving = false
  private var side: FloatingSide?
  private var reported: FloatingGeometry?
  private var anchorRect: CGRect = .zero
  private var follower: CADisplayLink?
  private var keyboard: UUID?
  private var scheduled = false

  override init() throws {
    try super.init()
    placeholder.isHidden = true
    placeholder.addSubview(content)
    overlay.bubble = bubble
    overlay.addSubview(bubble)
    overlay.onOutsidePress = { [weak self] in
      guard let self, self.dismissOnOutsidePress, self.attached, !self.leaving else { return }
      try? self.onDismiss?.callSync("outside")
    }
    bubble.onEscape = { [weak self] in
      guard let self, self.attached, !self.leaving else { return false }
      try? self.onDismiss?.callSync("escape")
      return true
    }
    spring.onChange = { [weak self] in self?.render($0) }
    placeholder.changedWindow = { [weak self] in
      guard let self else { return }
      if self.placeholder.window == nil { self.detach() } else { self.scheduleUpdate() }
    }
  }

  deinit {
    follower?.invalidate()
    if let keyboard { KeyboardFrame.shared.remove(keyboard) }
  }

  func appendChild(child: any HybridViewSpec) throws {
    content.addSubview(child.view)
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    guard child !== beforeChild else { return }
    content.insertSubview(child.view, belowSubview: beforeChild.view)
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    child.view.removeFromSuperview()
    child.parentReference = nil
  }

  func setFrame(frame: Frame) throws {
    placeholder.frame = CGRect(x: frame.x, y: frame.y, width: frame.width, height: frame.height)
    let size = CGSize(width: frame.width, height: frame.height)
    guard content.bounds.size != size else { return }
    content.bounds.size = size
    if attached { place() }
    scheduleUpdate()
  }

  func afterUpdate() {
    // Apply palette changes in the same commit as the content's text styles.
    if attached { style() }
    scheduleUpdate()
  }

  func snapshot() throws -> String {
    let frame = bubble.frame
    let visible = attached && !leaving
    let sideName = side?.stringValue ?? "none"
    return "{\"visible\":\(visible),\"side\":\"\(sideName)\",\"x\":\(frame.minX),\"y\":\(frame.minY),"
      + "\"width\":\(frame.width),\"height\":\(frame.height),\"progress\":\(spring.value),"
      + "\"anchorY\":\(anchorRect.minY),\"anchorBottom\":\(anchorRect.maxY)}"
  }

  // MARK: - Presentation

  private func scheduleUpdate() {
    guard !scheduled else { return }
    scheduled = true
    DispatchQueue.main.async { [weak self] in
      self?.scheduled = false
      self?.update()
    }
  }

  private var anchorView: UIView? { anchor?.view }

  private func update() {
    guard open, placeholder.window != nil, let anchorView, let window = anchorView.window else {
      close()
      return
    }
    if keyboard == nil, avoidKeyboard {
      keyboard = KeyboardFrame.shared.observe { [weak self] in self?.scheduleUpdate() }
    }
    anchorRect = anchorView.convert(anchorView.bounds, to: window)
    let geometry = resolveGeometry(in: window)
    if reported.map({ !same($0, geometry) }) ?? true {
      reported = geometry
      try? onGeometry?.callSync(geometry)
    }
    guard ready, content.bounds.width > 0, content.bounds.height > 0 else { return }
    if !attached {
      style()
      attach(to: window)
    } else if leaving {
      leaving = false
      enter()
    }
    place()
  }

  private func same(_ a: FloatingGeometry, _ b: FloatingGeometry) -> Bool {
    a.side == b.side && abs(a.available - b.available) < 0.5
      && abs(a.anchorWidth - b.anchorWidth) < 0.5 && abs(a.anchorHeight - b.anchorHeight) < 0.5
  }

  private func attach(to window: UIWindow) {
    attached = true
    leaving = false
    overlay.frame = window.bounds
    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    window.addSubview(overlay)
    bubble.addSubview(content)
    spring.set(0)
    place()
    enter()
    let link = CADisplayLink(target: FollowTarget(self), selector: #selector(FollowTarget.frame(_:)))
    link.add(to: .main, forMode: .common)
    follower = link
  }

  private func enter() {
    if motion.reduced {
      spring.animate(to: 1, duration: max(motion.exitDuration, 0.12), dampingRatio: 1) { [weak self] in
        try? self?.onSettled?.callSync(true)
      }
    } else {
      spring.animate(to: 1, duration: motion.enterDuration, dampingRatio: motion.enterDampingRatio) { [weak self] in
        try? self?.onSettled?.callSync(true)
      }
    }
  }

  private func close() {
    guard attached else {
      side = nil
      reported = nil
      return
    }
    guard !leaving else { return }
    leaving = true
    guard placeholder.window != nil, anchorView?.window != nil else { return detach() }
    spring.animate(to: 0, duration: motion.exitDuration, dampingRatio: 1) { [weak self] in
      guard let self, self.leaving else { return }
      self.detach()
    }
  }

  private func detach() {
    spring.stop()
    follower?.invalidate()
    follower = nil
    if let keyboard {
      KeyboardFrame.shared.remove(keyboard)
      self.keyboard = nil
    }
    let wasAttached = attached
    attached = false
    leaving = false
    side = nil
    reported = nil
    overlay.removeFromSuperview()
    bubble.transform = .identity
    bubble.alpha = 1
    content.frame.origin = .zero
    placeholder.addSubview(content)
    if wasAttached { try? onSettled?.callSync(false) }
  }

  fileprivate func follow() {
    guard attached, let anchorView, let window = anchorView.window else {
      if attached { detach() }
      return
    }
    let rect = anchorView.convert(anchorView.bounds, to: window)
    guard rect != anchorRect else { return }
    anchorRect = rect
    if !leaving { scheduleUpdate() } else { place() }
  }

  // MARK: - Geometry

  /// The physical side for a logical placement, after the layout direction.
  private func physical(_ side: FloatingSide, rtl: Bool) -> FloatingSide {
    switch side {
    case .start: return rtl ? .end : .start
    case .end: return rtl ? .start : .end
    default: return side
    }
  }

  private func opposite(_ side: FloatingSide) -> FloatingSide {
    switch side {
    case .top: .bottom
    case .bottom: .top
    case .start: .end
    case .end: .start
    }
  }

  private func safeArea(in window: UIWindow) -> CGRect {
    let inset = CGFloat(margin)
    var area = window.bounds.inset(by: window.safeAreaInsets).insetBy(dx: inset, dy: inset)
    if avoidKeyboard {
      let covered = KeyboardFrame.shared.overlap(in: window)
      if !covered.isEmpty, covered.minY < area.maxY {
        area.size.height = max(0, covered.minY - inset - area.minY)
      }
    }
    return area
  }

  /// Room for the panel on a physical side (`start` is left, `end` is right here).
  private func room(_ side: FloatingSide, in area: CGRect) -> CGFloat {
    let gap = CGFloat(offset + arrowSize)
    switch side {
    case .top: return anchorRect.minY - area.minY - gap
    case .bottom: return area.maxY - anchorRect.maxY - gap
    case .start: return anchorRect.minX - area.minX - gap
    case .end: return area.maxX - anchorRect.maxX - gap
    }
  }

  private func resolveGeometry(in window: UIWindow) -> FloatingGeometry {
    let area = safeArea(in: window)
    let rtl = anchorView?.effectiveUserInterfaceLayoutDirection == .rightToLeft
    let preferred = physical(placement, rtl: rtl)
    let vertical = preferred == .top || preferred == .bottom
    let measured = vertical ? content.bounds.height : content.bounds.width
    let needed = max(measured, 1)
    var chosen = side ?? preferred
    if side == nil {
      if flip, room(preferred, in: area) < needed, room(opposite(preferred), in: area) > room(preferred, in: area) {
        chosen = opposite(preferred)
      }
    } else if flip, room(chosen, in: area) < min(needed, 120),
              room(opposite(chosen), in: area) > room(chosen, in: area) {
      // Keep the side while the panel shows unless the room it has collapses, e.g. a keyboard.
      chosen = opposite(chosen)
    }
    side = chosen
    // Report the logical side back so React can order content away from the anchor.
    let logical: FloatingSide = chosen == .start || chosen == .end
      ? (rtl ? opposite(chosen) : chosen) : chosen
    return FloatingGeometry(
      side: logical,
      available: Double(max(0, room(chosen, in: area))),
      anchorWidth: Double(anchorRect.width),
      anchorHeight: Double(anchorRect.height)
    )
  }

  private func style() {
    overlay.interactive = interactive
    bubble.isUserInteractionEnabled = interactive
    bubble.accessibilityElementsHidden = accessibilityHidden
    bubble.accessibilityLabel = label
    // The panel's spring animates presentation. Palette updates must stay in sync with its text.
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }
    bubble.shape.fillColor = fillColor.map { UIColor(rgba: UInt32($0)).cgColor } ?? UIColor.secondarySystemBackground.cgColor
    bubble.shape.strokeColor = strokeColor.map { UIColor(rgba: UInt32($0)).cgColor }
    bubble.shape.lineWidth = strokeColor == nil ? 0 : 1 / max(bubble.traitCollection.displayScale, 1)
    bubble.layer.shadowColor = UIColor.black.cgColor
    bubble.layer.shadowOpacity = shadow ? 0.16 : 0
    bubble.layer.shadowRadius = 14
    bubble.layer.shadowOffset = CGSize(width: 0, height: 6)
  }

  /// Size the bubble around the content, place it beside the anchor inside the safe area, and
  /// put its transform origin on the point that faces the anchor.
  private func place() {
    guard attached, let window = overlay.window, let side else { return }
    overlay.excluded = anchorRect
    let area = safeArea(in: window)
    let size = content.bounds.size
    let arrow = CGFloat(arrowSize)
    let gap = CGFloat(offset)
    let vertical = side == .top || side == .bottom
    let bubbleSize = vertical
      ? CGSize(width: size.width, height: size.height + arrow)
      : CGSize(width: size.width + arrow, height: size.height)
    var origin = CGPoint.zero
    switch side {
    case .bottom: origin.y = anchorRect.maxY + gap
    case .top: origin.y = anchorRect.minY - gap - bubbleSize.height
    case .start: origin.x = anchorRect.minX - gap - bubbleSize.width
    case .end: origin.x = anchorRect.maxX + gap
    }
    if vertical {
      origin.x = clamp(anchorRect.midX - bubbleSize.width / 2, area.minX, area.maxX - bubbleSize.width)
    } else {
      origin.y = clamp(anchorRect.midY - bubbleSize.height / 2, area.minY, area.maxY - bubbleSize.height)
    }
    // The arrow points at the anchor's center, kept clear of the rounded corners.
    let radius = CGFloat(bubbleRadius)
    let along = vertical ? anchorRect.midX - origin.x : anchorRect.midY - origin.y
    let length = vertical ? bubbleSize.width : bubbleSize.height
    let tip = clamp(along, radius + arrow, length - radius - arrow)
    let contentOrigin: CGPoint
    let focus: CGPoint
    switch side {
    case .bottom:
      contentOrigin = CGPoint(x: 0, y: arrow)
      focus = CGPoint(x: tip, y: 0)
    case .top:
      contentOrigin = .zero
      focus = CGPoint(x: tip, y: bubbleSize.height)
    case .end:
      contentOrigin = CGPoint(x: arrow, y: 0)
      focus = CGPoint(x: 0, y: tip)
    case .start:
      contentOrigin = .zero
      focus = CGPoint(x: bubbleSize.width, y: tip)
    }
    let transform = bubble.transform
    bubble.transform = .identity
    bubble.layer.anchorPoint = CGPoint(
      x: bubbleSize.width > 0 ? focus.x / bubbleSize.width : 0.5,
      y: bubbleSize.height > 0 ? focus.y / bubbleSize.height : 0.5
    )
    bubble.bounds = CGRect(origin: .zero, size: bubbleSize)
    bubble.center = CGPoint(x: origin.x + focus.x, y: origin.y + focus.y)
    bubble.transform = transform
    content.frame = CGRect(origin: contentOrigin, size: size)
    let path = bubblePath(size: bubbleSize, content: CGRect(origin: contentOrigin, size: size), side: side, tip: tip)
    bubble.shape.frame = CGRect(origin: .zero, size: bubbleSize)
    bubble.shape.path = path
    bubble.layer.shadowPath = path
  }

  private func clamp(_ value: CGFloat, _ low: CGFloat, _ high: CGFloat) -> CGFloat {
    high < low ? low : min(max(value, low), high)
  }

  private func bubblePath(size: CGSize, content rect: CGRect, side: FloatingSide, tip: CGFloat) -> CGPath {
    let radius = min(CGFloat(bubbleRadius), rect.width / 2, rect.height / 2)
    let path = UIBezierPath(roundedRect: rect, cornerRadius: radius)
    let arrow = CGFloat(arrowSize)
    guard arrow > 0 else { return path.cgPath }
    let half = arrow
    let triangle = UIBezierPath()
    switch side {
    case .bottom:
      triangle.move(to: CGPoint(x: tip - half, y: rect.minY + 0.5))
      triangle.addQuadCurve(to: CGPoint(x: tip + half, y: rect.minY + 0.5), controlPoint: CGPoint(x: tip, y: rect.minY - arrow * 1.15))
    case .top:
      triangle.move(to: CGPoint(x: tip - half, y: rect.maxY - 0.5))
      triangle.addQuadCurve(to: CGPoint(x: tip + half, y: rect.maxY - 0.5), controlPoint: CGPoint(x: tip, y: rect.maxY + arrow * 1.15))
    case .end:
      triangle.move(to: CGPoint(x: rect.minX + 0.5, y: tip - half))
      triangle.addQuadCurve(to: CGPoint(x: rect.minX + 0.5, y: tip + half), controlPoint: CGPoint(x: rect.minX - arrow * 1.15, y: tip))
    case .start:
      triangle.move(to: CGPoint(x: rect.maxX - 0.5, y: tip - half))
      triangle.addQuadCurve(to: CGPoint(x: rect.maxX - 0.5, y: tip + half), controlPoint: CGPoint(x: rect.maxX + arrow * 1.15, y: tip))
    }
    triangle.close()
    path.append(triangle)
    path.usesEvenOddFillRule = false
    return path.cgPath
  }

  /// Progress 0 is hidden at the anchor, 1 at rest. The bubble fades, grows from the point that
  /// faces the anchor and moves away from it; reduced motion keeps only the fade.
  private func render(_ progress: CGFloat) {
    let shown = min(max(progress, 0), 1)
    bubble.alpha = shown
    guard !motion.reduced, let side else {
      bubble.transform = .identity
      return
    }
    let scale = CGFloat(motion.scale) + (1 - CGFloat(motion.scale)) * progress
    let distance = CGFloat(motion.travel) * (1 - progress)
    var shift = CGPoint.zero
    switch side {
    case .bottom: shift.y = -distance
    case .top: shift.y = distance
    case .end: shift.x = -distance
    case .start: shift.x = distance
    }
    bubble.transform = CGAffineTransform(translationX: shift.x, y: shift.y).scaledBy(x: scale, y: scale)
  }

  private final class FollowTarget: NSObject {
    weak var owner: HybridNativeFloatingPanel?
    init(_ owner: HybridNativeFloatingPanel) { self.owner = owner }
    @objc func frame(_ link: CADisplayLink) {
      guard let owner else { return link.invalidate() }
      owner.follow()
    }
  }
}
