internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class ProgressHostView: UIView {
  let progressView = UIProgressView(progressViewStyle: .default)
  let spinner = UIActivityIndicatorView(style: .medium)
  let barTrackView = UIView()
  let barFillView = UIView()

  var currentMode = "bar"
  var currentSize = "md"
  var currentProgress: CGFloat = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false

    barTrackView.isAccessibilityElement = false
    barTrackView.isUserInteractionEnabled = false
    barTrackView.clipsToBounds = true

    barFillView.isAccessibilityElement = false
    barFillView.isUserInteractionEnabled = false
    barTrackView.addSubview(barFillView)

    progressView.isAccessibilityElement = true
    progressView.trackTintColor = .clear
    progressView.progressTintColor = .clear
    progressView.backgroundColor = .clear

    spinner.isAccessibilityElement = true
    spinner.hidesWhenStopped = false

    addSubview(barTrackView)
    addSubview(progressView)
    addSubview(spinner)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  func barHeight() -> Float {
    switch currentSize {
    case "sm": return 4
    case "lg": return 10
    default: return 6
    }
  }

  func spinnerDiameter() -> Float {
    switch currentSize {
    case "sm": return 20
    case "lg": return 37
    default: return 28
    }
  }

  private func layoutBarFill() {
    let bounds = barTrackView.bounds
    let fillWidth = bounds.width * currentProgress
    let fillStart = effectiveUserInterfaceLayoutDirection == .rightToLeft
      ? bounds.width - fillWidth : 0
    barFillView.frame = CGRect(x: fillStart, y: 0, width: fillWidth, height: bounds.height)
    barFillView.layer.cornerRadius = bounds.height / 2
    barFillView.layer.cornerCurve = .continuous
  }

  func applyBarProgress(_ progress: CGFloat, animated: Bool) {
    let clamped = min(1, max(0, progress))
    let changed = abs(currentProgress - clamped) > 0.0001
    currentProgress = clamped
    if animated && changed && barTrackView.bounds.width > 0 {
      UIView.animate(withDuration: 0.22, delay: 0, options: [.curveEaseInOut, .beginFromCurrentState]) { [weak self] in
        self?.layoutBarFill()
      }
    } else {
      // Reduced motion, even mid-fill, shows the final value.
      if !animated { barFillView.layer.removeAllAnimations() }
      layoutBarFill()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if currentMode == "spinner" {
      let side = CGFloat(spinnerDiameter())
      let scale: CGFloat = currentSize == "md" ? 1.25 : 1.0
      spinner.transform = .identity
      spinner.bounds = CGRect(origin: .zero, size: CGSize(width: side, height: side))
      spinner.center = CGPoint(x: bounds.midX, y: bounds.midY)
      if scale != 1.0 {
        spinner.transform = CGAffineTransform(scaleX: scale, y: scale)
      }
    } else {
      let h = bounds.height > 0 ? bounds.height : CGFloat(barHeight())
      let y = (bounds.height - h) / 2
      let barFrame = CGRect(x: 0, y: y, width: bounds.width, height: h)
      let radius = h / 2
      barTrackView.frame = barFrame
      barTrackView.layer.cornerRadius = radius
      barTrackView.layer.cornerCurve = .continuous
      layoutBarFill()
      progressView.frame = barFrame
    }
  }
}

final class HybridNativeProgressView: HybridNativeProgressViewSpec {
  typealias AllowedChildrenType = Never

  let view = ProgressHostView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var mode = "bar" {
    didSet {
      guard mode != oldValue else { return }
      view.currentMode = mode
      NLMarkDirty(layoutNode.ref)
    }
  }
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
  var valueText: String?
  var busyLabel: String?
  var trackColor: Double?
  var indicatorColor: Double?

  override init() throws {
    try super.init()
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let host = Unmanaged<ProgressHostView>.fromOpaque(pointer).takeUnretainedValue()
      if host.currentMode == "spinner" {
        let side = host.spinnerDiameter()
        let w = widthMode == NLMeasureExactly ? width :
          widthMode == NLMeasureAtMost ? min(width, side) : side
        let h = heightMode == NLMeasureExactly ? height :
          heightMode == NLMeasureAtMost ? min(height, side) : side
        return NLSize(width: w, height: h)
      }
      let barHeight = host.barHeight()
      let w = widthMode == NLMeasureExactly ? width :
        widthMode == NLMeasureAtMost ? width : 160
      let h = heightMode == NLMeasureExactly ? height :
        heightMode == NLMeasureAtMost ? min(height, barHeight) : barHeight
      return NLSize(width: w, height: h)
    }
    afterUpdate()
  }

  func setFrame(frame: Frame) throws {
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
    view.setNeedsLayout()
    view.layoutIfNeeded()
  }

  func afterUpdate() {
    let isSpinner = mode == "spinner"
    view.currentMode = mode
    view.currentSize = size

    view.barTrackView.isHidden = isSpinner
    view.progressView.isHidden = isSpinner
    view.progressView.isAccessibilityElement = !isSpinner
    view.spinner.isHidden = !isSpinner
    view.spinner.isAccessibilityElement = isSpinner

    let indicator = indicatorColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.label
    let track = trackColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.secondarySystemFill

    if isSpinner {
      view.spinner.style = size == "lg" ? .large : .medium
      view.spinner.color = indicator
      view.spinner.accessibilityLabel = label
      view.spinner.accessibilityValue = busyLabel
      if animating {
        if !view.spinner.isAnimating { view.spinner.startAnimating() }
      } else if view.spinner.isAnimating {
        view.spinner.stopAnimating()
      }
    } else {
      if view.spinner.isAnimating { view.spinner.stopAnimating() }
      let clamped = Float(min(1, max(0, progress)))
      view.barTrackView.backgroundColor = track
      view.barFillView.backgroundColor = indicator
      view.applyBarProgress(CGFloat(clamped), animated: animating)
      view.progressView.setProgress(clamped, animated: animating)
      view.progressView.accessibilityLabel = label
      view.progressView.accessibilityValue = valueText ?? "\(Int(round(clamped * 100)))%"
      view.progressView.accessibilityTraits = .updatesFrequently
    }
    view.setNeedsLayout()
  }
}
