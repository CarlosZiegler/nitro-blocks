internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// One adjustable VoiceOver element per thumb so assistive users adjust min and max independently.
private final class RangeThumbAccessibilityElement: UIAccessibilityElement {
  let thumb: RangeThumb
  var onAdjust: ((RangeThumb, Bool) -> Void)?

  init(accessibilityContainer container: Any, thumb: RangeThumb) {
    self.thumb = thumb
    super.init(accessibilityContainer: container)
    isAccessibilityElement = true
  }

  override func accessibilityIncrement() {
    onAdjust?(thumb, true)
  }

  override func accessibilityDecrement() {
    onAdjust?(thumb, false)
  }
}

/// Custom dual-thumb range slider with an optional live-coloured histogram behind the track.
/// All drag math, non-crossing clamping, histogram colouring and haptic ticks run on the UI thread.
final class RangeSliderControl: UIControl {
  var labelText = "" { didSet { updateAccessibility() } }
  var minLabelText = "Minimum" { didSet { updateAccessibility() } }
  var maxLabelText = "Maximum" { didSet { updateAccessibility() } }
  var reducedMotion = false
  /// Reports each changed tuple during a touch drag instead of only once on release.
  var liveDrag = false
  var stepFraction: CGFloat = 0
  var minDistanceFraction: CGFloat = 0 {
    didSet {
      let clamped = min(max(minDistanceFraction, 0), 1)
      if clamped != minDistanceFraction { minDistanceFraction = clamped }
    }
  }

  var activeColor = UIColor.systemBlue { didSet { setNeedsDisplay(); updateThumbAppearance() } }
  var inactiveColor = UIColor.systemGray5 { didSet { setNeedsDisplay() } }
  var thumbColor = UIColor.white { didSet { updateThumbAppearance() } }
  var thumbBorderColor = UIColor.systemGray3 { didSet { updateThumbAppearance() } }
  var histogramActiveColor = UIColor.systemBlue { didSet { setNeedsDisplay() } }
  var histogramInactiveColor = UIColor.systemGray5 { didSet { setNeedsDisplay() } }
  var histogram: [CGFloat] = [] { didSet { invalidateIntrinsicContentSize(); setNeedsLayout(); setNeedsDisplay() } }
  var histogramHeight: CGFloat = 0 { didSet { invalidateIntrinsicContentSize(); setNeedsLayout(); setNeedsDisplay() } }

  var onStart: ((RangeThumb) -> Void)?
  var onChange: ((Double, Double, RangeThumb, Bool) -> Void)?
  var onEnd: ((Bool) -> Void)?
  var onAdjust: ((RangeThumb, Bool) -> Void)?

  private var lowValue: CGFloat = 0
  private var highValue: CGFloat = 1
  private var lowDescription = ""
  private var highDescription = ""
  private var activeThumb: RangeThumb?
  private var lastHapticSnapped: CGFloat?
  private var hitBoundary = false
  private var dragStartLow: CGFloat = -1
  private var dragStartHigh: CGFloat = -1

  private let lowThumbLayer = CALayer()
  private let highThumbLayer = CALayer()
  private let selectionHaptic = UISelectionFeedbackGenerator()
  private let thumbDiameter: CGFloat = 28
  private let trackHeight: CGFloat = 4
  private let minimumTrackHitHeight: CGFloat = 44

  private lazy var minA11yElement: RangeThumbAccessibilityElement = {
    let el = RangeThumbAccessibilityElement(accessibilityContainer: self, thumb: .min)
    el.onAdjust = { [weak self] thumb, inc in
      guard let self, self.isEnabled else { return }
      self.onAdjust?(thumb, inc)
    }
    return el
  }()

  private lazy var maxA11yElement: RangeThumbAccessibilityElement = {
    let el = RangeThumbAccessibilityElement(accessibilityContainer: self, thumb: .max)
    el.onAdjust = { [weak self] thumb, inc in
      guard let self, self.isEnabled else { return }
      self.onAdjust?(thumb, inc)
    }
    return el
  }()

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isOpaque = false
    isExclusiveTouch = true
    isAccessibilityElement = false

    configureThumbLayer(lowThumbLayer)
    configureThumbLayer(highThumbLayer)
    layer.addSublayer(lowThumbLayer)
    layer.addSublayer(highThumbLayer)
    accessibilityElements = [minA11yElement, maxA11yElement]
    updateThumbAppearance()
    updateAccessibility()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("RangeSliderControl is created in code.")
  }

  private var isRTL: Bool {
    effectiveUserInterfaceLayoutDirection == .rightToLeft
  }

  private var resolvedHistogramHeight: CGFloat {
    histogram.isEmpty ? 0 : max(histogramHeight, 0)
  }

  private var trackY: CGFloat {
    let hist = resolvedHistogramHeight
    if hist > 0 {
      return hist + thumbDiameter * 0.5 + 4
    }
    return bounds.height * 0.5
  }

  private var trackStartX: CGFloat { thumbDiameter * 0.5 + 2 }
  private var trackEndX: CGFloat { max(trackStartX, bounds.width - thumbDiameter * 0.5 - 2) }
  private var trackSpan: CGFloat { max(trackEndX - trackStartX, 1) }

  private func xForNormalized(_ t: CGFloat) -> CGFloat {
    let clamped = min(max(t, 0), 1)
    return isRTL ? trackEndX - clamped * trackSpan : trackStartX + clamped * trackSpan
  }

  private func normalizedForX(_ x: CGFloat) -> CGFloat {
    let raw = isRTL ? (trackEndX - x) / trackSpan : (x - trackStartX) / trackSpan
    return min(max(raw, 0), 1)
  }

  override var isEnabled: Bool {
    didSet {
      updateAccessibility()
      if !isEnabled, activeThumb != nil {
        finishTracking(completed: false)
      }
    }
  }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    let preferredWidth = size.width.isFinite && size.width > 0 ? max(160, size.width) : 240
    let hist = resolvedHistogramHeight
    let totalHeight = hist > 0 ? hist + minimumTrackHitHeight + 4 : minimumTrackHitHeight
    return CGSize(width: preferredWidth, height: max(minimumTrackHitHeight, totalHeight))
  }

  override var intrinsicContentSize: CGSize {
    sizeThatFits(CGSize(width: UIView.noIntrinsicMetric, height: UIView.noIntrinsicMetric))
  }

  func setValues(low: Double, high: Double, lowDescription: String, highDescription: String) {
    self.lowDescription = lowDescription
    self.highDescription = highDescription
    if activeThumb == nil {
      let clampedLow = CGFloat(min(max(low, 0), 1))
      let clampedHigh = CGFloat(min(max(high, Double(clampedLow)), 1))
      if abs(lowValue - clampedLow) > 1e-6 || abs(highValue - clampedHigh) > 1e-6 {
        lowValue = clampedLow
        highValue = clampedHigh
        layoutThumbs(animated: false)
        setNeedsDisplay()
      }
    }
    updateAccessibility()
  }

  // MARK: - Drawing (Histogram + Track)

  override func layoutSubviews() {
    super.layoutSubviews()
    layoutThumbs(animated: false)
    updateAccessibilityFrames()
    setNeedsDisplay()
  }

  override func draw(_ rect: CGRect) {
    guard let ctx = UIGraphicsGetCurrentContext(), bounds.width > 0, bounds.height > 0 else { return }

    let y = trackY
    let startX = trackStartX
    let endX = trackEndX
    let lowX = xForNormalized(lowValue)
    let highX = xForNormalized(highValue)
    let rangeLeft = min(lowX, highX)
    let rangeRight = max(lowX, highX)

    // 1. Histogram bars behind/above the track, coloured live inside [lowValue, highValue].
    let histHeight = resolvedHistogramHeight
    let count = histogram.count
    if histHeight > 0 && count > 0 {
      let gap: CGFloat = count > 30 ? 1.5 : 2.5
      let totalGap = gap * CGFloat(max(count - 1, 0))
      let barWidth = max(1.5, (trackSpan - totalGap) / CGFloat(count))
      let baseY = y - trackHeight * 0.5
      let maxBarHeight = max(histHeight - 2, 4)

      for i in 0..<count {
        let normalizedHeight = min(max(histogram[i], 0), 1)
        let visualHeight = normalizedHeight <= 0.001 ? 2 : max(3, normalizedHeight * maxBarHeight)
        let binCenterT = (CGFloat(i) + 0.5) / CGFloat(count)
        let inRange = binCenterT >= lowValue - 1e-4 && binCenterT <= highValue + 1e-4

        let visualIndex = isRTL ? (count - 1 - i) : i
        let barX = startX + CGFloat(visualIndex) * (barWidth + gap)
        let barRect = CGRect(x: barX, y: baseY - visualHeight, width: barWidth, height: visualHeight)
        let corner = min(barWidth * 0.45, 2.5)
        let path = UIBezierPath(
          roundedRect: barRect,
          byRoundingCorners: [.topLeft, .topRight],
          cornerRadii: CGSize(width: corner, height: corner)
        )
        (inRange ? histogramActiveColor : histogramInactiveColor).setFill()
        path.fill()
      }
    }

    // 2. Inactive full track.
    let trackRect = CGRect(x: startX, y: y - trackHeight * 0.5, width: max(endX - startX, 0), height: trackHeight)
    let trackPath = UIBezierPath(roundedRect: trackRect, cornerRadius: trackHeight * 0.5)
    inactiveColor.setFill()
    ctx.addPath(trackPath.cgPath)
    ctx.fillPath()

    // 3. Active range segment between the two thumbs.
    let activeRect = CGRect(x: rangeLeft, y: y - trackHeight * 0.5, width: max(rangeRight - rangeLeft, 0), height: trackHeight)
    let activePath = UIBezierPath(roundedRect: activeRect, cornerRadius: trackHeight * 0.5)
    activeColor.setFill()
    ctx.addPath(activePath.cgPath)
    ctx.fillPath()
  }

  // MARK: - Thumbs

  private func configureThumbLayer(_ thumb: CALayer) {
    thumb.bounds = CGRect(x: 0, y: 0, width: thumbDiameter, height: thumbDiameter)
    thumb.cornerRadius = thumbDiameter * 0.5
    thumb.borderWidth = 1
    thumb.shadowColor = UIColor.black.cgColor
    thumb.shadowOpacity = 0.16
    thumb.shadowRadius = 4
    thumb.shadowOffset = CGSize(width: 0, height: 2)
  }

  private func updateThumbAppearance() {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for thumb in [lowThumbLayer, highThumbLayer] {
      thumb.backgroundColor = thumbColor.cgColor
      thumb.borderColor = thumbBorderColor.cgColor
    }
    CATransaction.commit()
  }

  private func layoutThumbs(animated: Bool) {
    let y = trackY
    CATransaction.begin()
    CATransaction.setDisableActions(!animated)
    lowThumbLayer.position = CGPoint(x: xForNormalized(lowValue), y: y)
    highThumbLayer.position = CGPoint(x: xForNormalized(highValue), y: y)
    CATransaction.commit()
  }

  private func setThumbExpanded(_ thumb: RangeThumb, expanded: Bool) {
    let targetLayer = thumb == .min ? lowThumbLayer : highThumbLayer
    if expanded {
      // Bring active thumb to front so it stays cleanly above the other thumb when adjacent.
      targetLayer.zPosition = 2
      (thumb == .min ? highThumbLayer : lowThumbLayer).zPosition = 1
    }
    let scale: CGFloat = expanded && !reducedMotion ? 1.08 : 1.0
    if reducedMotion {
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      targetLayer.transform = CATransform3DMakeScale(scale, scale, 1)
      CATransaction.commit()
      return
    }
    let anim = CASpringAnimation(keyPath: "transform.scale")
    anim.fromValue = (targetLayer.presentation()?.value(forKeyPath: "transform.scale") as? CGFloat) ?? 1.0
    anim.toValue = scale
    anim.damping = 16
    anim.stiffness = 320
    anim.mass = 0.8
    anim.duration = anim.settlingDuration
    targetLayer.transform = CATransform3DMakeScale(scale, scale, 1)
    targetLayer.add(anim, forKey: "thumbScale")
  }

  // MARK: - Touch Tracking

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    if let pan = gestureRecognizer as? UIPanGestureRecognizer {
      let velocity = pan.velocity(in: self)
      // Let vertical scroll pass through, but keep horizontal drags for the slider thumbs.
      return abs(velocity.y) > abs(velocity.x) * 1.4
    }
    return super.gestureRecognizerShouldBegin(gestureRecognizer)
  }

  override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
    guard isEnabled else { return false }
    let point = touch.location(in: self)
    let lowX = xForNormalized(lowValue)
    let highX = xForNormalized(highValue)
    let distLow = abs(point.x - lowX)
    let distHigh = abs(point.x - highX)

    let chosen: RangeThumb
    if abs(distLow - distHigh) < 1 {
      // Tie-breaker when thumbs sit on the same point: pick the thumb that has room to move toward the touch.
      let t = normalizedForX(point.x)
      chosen = t < lowValue ? .min : .max
    } else {
      chosen = distLow <= distHigh ? .min : .max
    }

    activeThumb = chosen
    lastHapticSnapped = chosen == .min ? lowValue : highValue
    dragStartLow = lowValue
    dragStartHigh = highValue
    hitBoundary = false
    selectionHaptic.prepare()
    setThumbExpanded(chosen, expanded: true)
    onStart?(chosen)
    updateActiveThumb(at: point.x)
    return true
  }

  override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
    guard isEnabled, activeThumb != nil else { return false }
    updateActiveThumb(at: touch.location(in: self).x)
    return true
  }

  override func endTracking(_ touch: UITouch?, with event: UIEvent?) {
    if let touch, isEnabled {
      updateActiveThumb(at: touch.location(in: self).x)
    }
    super.endTracking(touch, with: event)
    finishTracking(completed: true)
  }

  override func cancelTracking(with event: UIEvent?) {
    super.cancelTracking(with: event)
    finishTracking(completed: false)
  }

  private func finishTracking(completed: Bool) {
    guard let thumb = activeThumb else { return }
    activeThumb = nil
    if completed && (abs(lowValue - dragStartLow) > 1e-6 || abs(highValue - dragStartHigh) > 1e-6) {
      onChange?(Double(lowValue), Double(highValue), thumb, true)
    }
    lastHapticSnapped = nil
    setThumbExpanded(thumb, expanded: false)
    updateAccessibilityFrames()
    onEnd?(completed)
  }

  private func snapNormalized(_ value: CGFloat) -> CGFloat {
    guard stepFraction > 1e-6 else { return value }
    let snapped = (value / stepFraction).rounded() * stepFraction
    if abs(1 - value) < abs(value - snapped) { return 1 }
    return min(max(snapped, 0), 1)
  }

  private func updateActiveThumb(at x: CGFloat) {
    guard let thumb = activeThumb else { return }
    let raw = normalizedForX(x)
    let snapped = snapNormalized(raw)

    let prevLow = lowValue
    let prevHigh = highValue
    var atBoundary = false

    switch thumb {
    case .min:
      let maxAllowed = max(0, highValue - minDistanceFraction)
      let clamped = min(max(snapped, 0), maxAllowed)
      atBoundary = clamped <= 1e-6 || clamped >= maxAllowed - 1e-6
      lowValue = clamped
    case .max:
      let minAllowed = min(1, lowValue + minDistanceFraction)
      let clamped = min(max(snapped, minAllowed), 1)
      atBoundary = clamped >= 1 - 1e-6 || clamped <= minAllowed + 1e-6
      highValue = clamped
    }

    let moved = abs(lowValue - prevLow) > 1e-6 || abs(highValue - prevHigh) > 1e-6
    if moved {
      // Haptic tick on every stepped change or when hitting an edge/minDistance stop.
      let current = thumb == .min ? lowValue : highValue
      if stepFraction > 1e-6 {
        if lastHapticSnapped == nil || abs(current - (lastHapticSnapped ?? 0)) >= stepFraction * 0.5 {
          selectionHaptic.selectionChanged()
          selectionHaptic.prepare()
          lastHapticSnapped = current
        }
      } else if atBoundary && !hitBoundary {
        selectionHaptic.selectionChanged()
        selectionHaptic.prepare()
      }
      hitBoundary = atBoundary

      layoutThumbs(animated: false)
      setNeedsDisplay()
      updateAccessibilityFrames()
      if liveDrag {
        // Snapped values only change on a step, so stepped drags report once per step.
        onChange?(Double(lowValue), Double(highValue), thumb, true)
      }
    }
  }

  // MARK: - Accessibility

  private func updateAccessibility() {
    let traits: UIAccessibilityTraits = isEnabled ? [.adjustable] : [.adjustable, .notEnabled]
    minA11yElement.accessibilityTraits = traits
    maxA11yElement.accessibilityTraits = traits

    let prefix = labelText.isEmpty ? "" : "\(labelText), "
    minA11yElement.accessibilityLabel = "\(prefix)\(minLabelText)"
    maxA11yElement.accessibilityLabel = "\(prefix)\(maxLabelText)"
    minA11yElement.accessibilityValue = lowDescription
    maxA11yElement.accessibilityValue = highDescription
    updateAccessibilityFrames()
  }

  private func updateAccessibilityFrames() {
    let y = trackY
    let hit: CGFloat = 44
    minA11yElement.accessibilityFrameInContainerSpace = CGRect(
      x: xForNormalized(lowValue) - hit * 0.5,
      y: y - hit * 0.5,
      width: hit,
      height: hit
    )
    maxA11yElement.accessibilityFrameInContainerSpace = CGRect(
      x: xForNormalized(highValue) - hit * 0.5,
      y: y - hit * 0.5,
      width: hit,
      height: hit
    )
  }
}

final class HybridNativeRangeSlider: HybridNativeRangeSliderSpec {
  typealias AllowedChildrenType = Never

  let view = RangeSliderControl()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.labelText = label } }
  var minLabel = "Minimum" { didSet { view.minLabelText = minLabel } }
  var maxLabel = "Maximum" { didSet { view.maxLabelText = maxLabel } }
  var disabled = false { didSet { view.isEnabled = !disabled } }
  var liveDrag = false { didSet { view.liveDrag = liveDrag } }
  var reducedMotion = false { didSet { view.reducedMotion = reducedMotion } }
  var stepFraction: Double = 0 { didSet { view.stepFraction = CGFloat(max(0, stepFraction)) } }
  var minDistanceFraction: Double = 0 {
    didSet { view.minDistanceFraction = CGFloat(min(max(minDistanceFraction, 0), 1)) }
  }
  var activeColor: Double = 0x0054C6FF {
    didSet { view.activeColor = UIColor(rgba: UInt32(activeColor)) }
  }
  var inactiveColor: Double = 0xE8EAF0FF {
    didSet { view.inactiveColor = UIColor(rgba: UInt32(inactiveColor)) }
  }
  var thumbColor: Double = 0xFFFFFFFF {
    didSet { view.thumbColor = UIColor(rgba: UInt32(thumbColor)) }
  }
  var thumbBorderColor: Double = 0x787B86FF {
    didSet { view.thumbBorderColor = UIColor(rgba: UInt32(thumbBorderColor)) }
  }
  var histogramActiveColor: Double = 0x0054C6FF {
    didSet { view.histogramActiveColor = UIColor(rgba: UInt32(histogramActiveColor)) }
  }
  var histogramInactiveColor: Double = 0xE8EAF0FF {
    didSet { view.histogramInactiveColor = UIColor(rgba: UInt32(histogramInactiveColor)) }
  }
  var histogram: [Double] = [] {
    didSet { view.histogram = histogram.map { CGFloat($0) } }
  }
  var histogramHeight: Double = 0 {
    didSet { view.histogramHeight = CGFloat(max(0, histogramHeight)) }
  }

  var onStart: (any Callback<RangeThumb, Void>)?
  var onChange: (any Callback<(Double, Double, RangeThumb, Bool), Void>)?
  var onEnd: (any Callback<Bool, Void>)?
  var onAdjust: (any Callback<(RangeThumb, Bool), Void>)?

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.onStart = { [weak self] thumb in
      self?.onStart?.callAndForget(thumb)
    }
    view.onChange = { [weak self] low, high, thumb, fromTouch in
      self?.onChange?.callAndForget((low, high, thumb, fromTouch))
    }
    view.onEnd = { [weak self] completed in
      self?.onEnd?.callAndForget(completed)
    }
    view.onAdjust = { [weak self] thumb, increment in
      do { try self?.onAdjust?.callSync((thumb, increment)) }
      catch { UIErrorHandler.report(error) }
    }
  }

  func setValues(low: Double, high: Double, lowDescription: String, highDescription: String) {
    view.setValues(low: low, high: high, lowDescription: lowDescription, highDescription: highDescription)
  }
}
