internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class SlideConfirmControl: UIControl {
  private let fill = UIView()
  private let thumb = UIView()
  private let glyph = UILabel()
  private let instruction = UILabel()
  private let spinner = UIActivityIndicatorView(style: .medium)
  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(drag(_:)))
  private var animator: UIViewPropertyAnimator?
  private var progress: CGFloat = 0
  private var dragStart: CGFloat = 0
  private var crossed = false
  private var committed = false
  private var spec: SlideAppearance?
  private lazy var thresholdFeedback = UISelectionFeedbackGenerator()
  var confirm: ((Bool) -> Bool)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    clipsToBounds = true
    isAccessibilityElement = true
    instruction.font = .preferredFont(forTextStyle: .callout)
    instruction.adjustsFontForContentSizeCategory = true
    instruction.adjustsFontSizeToFitWidth = true
    instruction.minimumScaleFactor = 0.6
    instruction.textAlignment = .center
    instruction.numberOfLines = 2
    glyph.font = .preferredFont(forTextStyle: .title3)
    glyph.textAlignment = .center
    spinner.hidesWhenStopped = true
    [fill, instruction, thumb].forEach { addSubview($0); $0.isUserInteractionEnabled = false }
    thumb.addSubview(glyph)
    thumb.addSubview(spinner)
    addGestureRecognizer(pan)
  }

  required init?(coder: NSCoder) { nil }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    CGSize(width: min(size.width, 340), height: max(56, instruction.font.lineHeight * 2 + 12))
  }

  var rtl: Bool { effectiveUserInterfaceLayoutDirection == .rightToLeft }
  private let inset: CGFloat = 4
  private var thumbSide: CGFloat { max(0, bounds.height - inset * 2) }
  private var travel: CGFloat { max(0, bounds.width - thumbSide - inset * 2) }

  func render(_ next: SlideAppearance?) {
    guard let next else { return }
    let previous = spec
    spec = next
    if next.revision != previous?.revision && (next.phase == "idle" || next.phase == "error") {
      committed = false
    }
    isEnabled = !next.disabled
    accessibilityLabel = next.label
    accessibilityValue = next.statusLabel.isEmpty ? nil : next.statusLabel
    accessibilityHint = next.disabled ? nil : next.hint
    accessibilityTraits = next.disabled ? [.button, .notEnabled] : .button
    backgroundColor = UIColor(rgba: UInt32(next.track))
    fill.backgroundColor = UIColor(rgba: UInt32(next.fill))
    thumb.backgroundColor = UIColor(rgba: UInt32(next.thumb))
    glyph.textColor = UIColor(rgba: UInt32(next.thumbForeground))
    spinner.color = glyph.textColor
    instruction.textColor = UIColor(rgba: UInt32(next.foreground))
    instruction.text = next.statusLabel.isEmpty ? next.label : next.statusLabel
    glyph.text = next.phase == "success" ? "✓" : rtl ? "‹" : "›"
    glyph.isHidden = next.phase == "pending"
    if next.phase == "pending" && !next.reducedMotion && window != nil {
      spinner.startAnimating()
    } else {
      spinner.stopAnimating()
      if next.phase == "pending" { glyph.text = "…"; glyph.isHidden = false }
    }

    if next.disabled && (pan.state == .began || pan.state == .changed) {
      pan.isEnabled = false
      pan.isEnabled = true
    }
    let dragging = pan.state == .began || pan.state == .changed
    if previous?.revision != next.revision || (!dragging && previous?.reducedMotion != next.reducedMotion) {
      move(to: target, spring: next.phase != "success")
    } else {
      setNeedsLayout()
    }
  }

  private var showsOutcome: Bool { spec?.phase == "pending" || spec?.phase == "success" }
  private var target: CGFloat { committed || showsOutcome ? 1 : 0 }

  override func layoutSubviews() {
    super.layoutSubviews()
    layer.cornerRadius = bounds.height / 2
    thumb.layer.cornerRadius = thumbSide / 2
    fill.layer.cornerRadius = bounds.height / 2
    drawProgress(progress)
  }

  private func drawProgress(_ value: CGFloat) {
    let displacement = travel * value
    let fillWidth = min(bounds.width, displacement + thumbSide + inset * 2)
    fill.frame = CGRect(x: rtl ? bounds.width - fillWidth : 0, y: 0, width: fillWidth, height: bounds.height)
    let x = rtl ? bounds.width - inset - thumbSide - displacement : inset + displacement
    thumb.frame = CGRect(x: x, y: inset, width: thumbSide, height: thumbSide)
    glyph.frame = thumb.bounds
    spinner.center = CGPoint(x: thumb.bounds.midX, y: thumb.bounds.midY)
    let labelWidth = max(0, bounds.width - thumbSide - inset * 4)
    let labelX = (rtl == !showsOutcome) ? inset * 2 : thumbSide + inset * 2
    instruction.frame = CGRect(x: labelX, y: 0, width: labelWidth, height: bounds.height)
    instruction.alpha = showsOutcome ? 1 : 1 - min(1, value * 1.65)
  }

  override var isHighlighted: Bool {
    didSet { glyph.alpha = isHighlighted || pan.state == .began || pan.state == .changed ? pressOpacity : 1 }
  }

  private var pressOpacity: CGFloat { spec?.pressedOpacity ?? 1 }

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === pan else { return super.gestureRecognizerShouldBegin(gestureRecognizer) }
    guard isEnabled, !committed, travel > 0 else { return false }
    let position = pan.location(in: self).applying(CGAffineTransform(translationX: -pan.translation(in: self).x, y: -pan.translation(in: self).y))
    let velocity = pan.velocity(in: self)
    let hit = thumb.layer.presentation()?.frame ?? thumb.frame
    return hit.insetBy(dx: -16, dy: -12).contains(position) && abs(velocity.x) > abs(velocity.y)
  }

  @objc private func drag(_ gesture: UIPanGestureRecognizer) {
    switch gesture.state {
    case .began:
      glyph.alpha = pressOpacity
      dragStart = visibleProgress
      animator?.stopAnimation(true)
      animator = nil
      progress = dragStart
      crossed = progress >= (spec?.threshold ?? 0.85)
      thresholdFeedback.prepare()
      fallthrough
    case .changed:
      track(gesture)
    case .ended:
      glyph.alpha = 1
      track(gesture)
      if crossed && commit(touch: true) { return }
      move(to: target, spring: true)
    case .cancelled, .failed:
      glyph.alpha = 1
      move(to: target, spring: true)
    default: break
    }
  }

  private func track(_ gesture: UIPanGestureRecognizer) {
    guard travel > 0 else { return }
    let translation = gesture.translation(in: self).x * (rtl ? -1 : 1)
    progress = min(1, max(0, dragStart + translation / travel))
    drawProgress(progress)
    let reached = progress >= (spec?.threshold ?? 0.85)
    if reached && !crossed { thresholdFeedback.selectionChanged() }
    crossed = reached
  }

  private var visibleProgress: CGFloat {
    guard animator?.isRunning == true, let visible = thumb.layer.presentation(), travel > 0 else { return progress }
    let offset = rtl ? bounds.width - visible.frame.maxX - inset : visible.frame.minX - inset
    return max(0, min(1, offset / travel))
  }

  private func move(to next: CGFloat, spring: Bool) {
    let visible = visibleProgress
    animator?.stopAnimation(true)
    animator = nil
    progress = next
    guard let spec, !spec.reducedMotion, spec.duration > 0, window != nil, abs(visible - next) > 0.001 else {
      drawProgress(next)
      return
    }
    drawProgress(visible)
    let animation = spring
      ? UIViewPropertyAnimator(duration: spec.duration * 1.6, dampingRatio: spec.damping)
      : UIViewPropertyAnimator(duration: spec.duration, curve: .easeOut)
    animation.addAnimations { [weak self] in self?.drawProgress(next) }
    animator = animation
    animation.startAnimation()
  }

  override func accessibilityActivate() -> Bool {
    commit(touch: false)
  }

  private func commit(touch: Bool) -> Bool {
    guard isEnabled, !committed, let confirm else { return false }
    committed = true
    let accepted = confirm(touch)
    if !accepted { committed = false }
    move(to: target, spring: true)
    return accepted
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { animator?.stopAnimation(true); animator = nil; spinner.stopAnimating() }
    else if spec?.phase == "pending" && spec?.reducedMotion == false { spinner.startAnimating() }
  }
}

final class HybridNativeSlideConfirm: HybridNativeSlideConfirmSpec {
  typealias AllowedChildrenType = Never
  let view = SlideConfirmControl()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var appearance: SlideAppearance? {
    didSet { if appearance != oldValue { view.render(appearance) } }
  }
  var onConfirm: (any Callback<Bool, Bool>)?

  override init() throws {
    try super.init()
    view.confirm = { [weak self] touch in
      do { return try self?.onConfirm?.callSync(touch) ?? false }
      catch { UIErrorHandler.report(error); return false }
    }
    registerSelectionMeasure(layoutNode, view: view)
  }
}
