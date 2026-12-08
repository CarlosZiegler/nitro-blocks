internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class PasscodeDotsView: UIView {
  var reducedMotion = false { didSet { if reducedMotion { stopMotion() } } }
  var duration = 0.22
  var privacy = false { didSet { if !privacy { removeCover() } } }
  var coverColor = UIColor.systemBackground { didSet { cover?.backgroundColor = coverColor } }
  var onDeactivate: (() -> Void)?
  private var cover: UIView?
  private var dots: [CALayer] = []
  private var content: PasscodeDotsContent?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    accessibilityTraits = .staticText
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(obscure(_:)), name: UIScene.willDeactivateNotification, object: nil)
    center.addObserver(self, selector: #selector(restore(_:)), name: UIScene.didActivateNotification, object: nil)
    center.addObserver(self, selector: #selector(backgrounded(_:)), name: UIScene.didEnterBackgroundNotification, object: nil)
  }

  required init?(coder: NSCoder) { nil }
  deinit { NotificationCenter.default.removeObserver(self) }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    CGSize(width: min(size.width, 240), height: 36)
  }

  func render(_ next: PasscodeDotsContent?) {
    guard let next else { return }
    let previous = content
    content = next
    accessibilityLabel = next.label
    let count = max(0, min(12, Int(next.length)))
    if dots.count != count {
      dots.forEach { $0.removeFromSuperlayer() }
      dots = (0..<count).map { _ in
        let dot = CALayer()
        dot.cornerRadius = 6
        layer.addSublayer(dot)
        return dot
      }
      setNeedsLayout()
    }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for (index, dot) in dots.enumerated() {
      let filled = index < Int(next.filled)
      let color = next.invalid ? next.errorColor : filled ? next.activeColor : next.inactiveColor
      dot.backgroundColor = UIColor(rgba: UInt32(color)).withAlphaComponent(filled ? 1 : 0.35).cgColor
      if !reducedMotion, duration > 0, filled, Double(index) >= (previous?.filled ?? 0) {
        let bounce = CASpringAnimation(keyPath: "transform.scale")
        bounce.fromValue = 0.82
        bounce.toValue = 1
        bounce.duration = duration
        bounce.stiffness = 420
        bounce.damping = 20
        dot.add(bounce, forKey: "fill")
      }
    }
    CATransaction.commit()
    if !reducedMotion, next.errorRevision != (previous?.errorRevision ?? 0) {
      fintechShake(self, duration: duration)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard !dots.isEmpty else { return }
    let stride = min(24, bounds.width / CGFloat(dots.count))
    let start = (bounds.width - CGFloat(dots.count - 1) * stride) / 2
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for (index, dot) in dots.enumerated() {
      dot.bounds = CGRect(x: 0, y: 0, width: 12, height: 12)
      let slot = effectiveUserInterfaceLayoutDirection == .rightToLeft ? dots.count - 1 - index : index
      dot.position = CGPoint(x: start + CGFloat(slot) * stride, y: bounds.midY)
    }
    CATransaction.commit()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { removeCover(); stopMotion() }
  }

  private func belongs(_ notification: Notification) -> Bool {
    guard let scene = notification.object as? UIWindowScene else { return false }
    return window?.windowScene === scene
  }

  @objc private func obscure(_ notification: Notification) {
    guard privacy, cover == nil, belongs(notification), let window else { return }
    let shield = UIView(frame: window.bounds)
    shield.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    shield.backgroundColor = coverColor
    shield.accessibilityViewIsModal = true
    window.addSubview(shield)
    cover = shield
  }

  @objc private func backgrounded(_ notification: Notification) {
    if belongs(notification) { onDeactivate?() }
  }

  @objc private func restore(_ notification: Notification) {
    if belongs(notification) { removeCover() }
  }

  private func removeCover() { cover?.removeFromSuperview(); cover = nil }

  private func stopMotion() {
    layer.removeAnimation(forKey: "fintechShake")
    dots.forEach { $0.removeAnimation(forKey: "fill") }
  }
}

final class HybridNativePasscodeDots: HybridNativePasscodeDotsSpec {
  typealias AllowedChildrenType = Never
  let view = PasscodeDotsView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var content: PasscodeDotsContent? { didSet { view.render(content) } }
  var reducedMotion = false { didSet { view.reducedMotion = reducedMotion } }
  var duration = 0.22 { didSet { view.duration = duration } }
  var privacy = false { didSet { view.privacy = privacy } }
  var coverColor: Double = 0xffffffff { didSet { view.coverColor = UIColor(rgba: UInt32(coverColor)) } }
  var onDeactivate: (any Callback<(), Void>)?

  override init() throws {
    try super.init()
    view.onDeactivate = { [weak self] in
      // The callback handles lifecycle state only, without digit payloads.
      _ = try? self?.onDeactivate?.callSync()
    }
    registerSelectionMeasure(layoutNode, view: view)
  }
}
