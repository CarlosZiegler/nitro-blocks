internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class GaugeRingView: UIView {
  let track = CAShapeLayer()
  let arc = CAShapeLayer()
  var currentSize = "md"
  private var appliedTarget: CGFloat?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    accessibilityTraits = .updatesFrequently
    track.fillColor = UIColor.clear.cgColor
    arc.fillColor = UIColor.clear.cgColor
    track.lineCap = .round
    arc.lineCap = .round
    layer.addSublayer(track)
    layer.addSublayer(arc)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("GaugeRingView is created in code.")
  }

  func diameter() -> CGFloat {
    switch currentSize {
    case "sm": return 48
    case "lg": return 120
    default: return 84
    }
  }

  func strokeWidth() -> CGFloat {
    switch currentSize {
    case "sm": return 4
    case "lg": return 10
    default: return 7
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let stroke = strokeWidth()
    let side = min(bounds.width, bounds.height)
    let radius = max(0, (side - stroke) / 2)
    let center = CGPoint(x: bounds.midX, y: bounds.midY)
    let path = UIBezierPath(
      arcCenter: center,
      radius: radius,
      startAngle: -.pi / 2,
      endAngle: .pi * 1.5,
      clockwise: true
    )
    track.frame = bounds
    arc.frame = bounds
    track.path = path.cgPath
    arc.path = path.cgPath
    track.lineWidth = stroke
    arc.lineWidth = stroke
  }

  /// The first prop batch snaps. An unchanged target keeps the running animation.
  /// Reduced motion cancels it and snaps.
  func apply(progress: CGFloat, animated: Bool) {
    let next = min(1, max(0, progress))
    if animated, appliedTarget == next { return }
    let shouldAnimate = animated && appliedTarget != nil
    let from = arc.presentation()?.strokeEnd ?? arc.strokeEnd
    appliedTarget = next

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    arc.strokeEnd = next
    CATransaction.commit()
    guard shouldAnimate else {
      arc.removeAnimation(forKey: "strokeEnd")
      return
    }
    let animation = CABasicAnimation(keyPath: "strokeEnd")
    animation.fromValue = from
    animation.toValue = next
    animation.duration = 0.35
    animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
    arc.add(animation, forKey: "strokeEnd")
  }
}

final class HybridNativeGaugeView: HybridNativeGaugeViewSpec {
  typealias AllowedChildrenType = Never

  let view = GaugeRingView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var progress: Double = 0
  var size = "md" {
    didSet {
      guard size != oldValue else { return }
      view.currentSize = size
      NLMarkDirty(layoutNode.ref)
    }
  }
  var animating = true
  var label = ""
  var valueText = ""
  var trackColor: Double?
  var indicatorColor: Double?

  override init() throws {
    try super.init()
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let ring = Unmanaged<GaugeRingView>.fromOpaque(pointer).takeUnretainedValue()
      let side = Float(ring.diameter())
      func fit(_ limit: Float, _ mode: NLConstraintMode) -> Float {
        guard limit.isFinite else { return side }
        if mode == NLMeasureExactly { return limit }
        return mode == NLMeasureAtMost ? min(limit, side) : side
      }
      return NLSize(width: fit(width, widthMode), height: fit(height, heightMode))
    }
  }

  func setFrame(frame: Frame) throws {
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
    view.setNeedsLayout()
    view.layoutIfNeeded()
  }

  func afterUpdate() {
    view.currentSize = size
    let track = trackColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.secondarySystemFill
    let indicator = indicatorColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.label
    view.track.strokeColor = track.cgColor
    view.arc.strokeColor = indicator.cgColor
    view.accessibilityLabel = label
    view.accessibilityValue = valueText
    view.apply(progress: CGFloat(progress), animated: animating)
    view.setNeedsLayout()
  }
}
