internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class BusyIndicatorView: UIView {
  let spinner = UIActivityIndicatorView(style: .medium)
  var diameter: CGFloat = 20 { didSet { setNeedsLayout() } }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true
    spinner.hidesWhenStopped = false
    addSubview(spinner)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("BusyIndicatorView is created in code.")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    spinner.transform = .identity
    spinner.sizeToFit()
    let natural = max(spinner.bounds.width, 1)
    spinner.center = CGPoint(x: bounds.midX, y: bounds.midY)
    spinner.transform = CGAffineTransform(scaleX: diameter / natural, y: diameter / natural)
  }

  /// UIKit stops a spinner that leaves the window. Resume it when the view returns.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil, animating { spinner.startAnimating() }
  }

  var animating = true {
    didSet { animating ? spinner.startAnimating() : spinner.stopAnimating() }
  }
}

final class HybridNativeBusyIndicator: HybridNativeBusyIndicatorSpec {
  typealias AllowedChildrenType = Never

  let view = BusyIndicatorView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var color: Double? {
    didSet { view.spinner.color = color.map { UIColor(rgba: UInt32($0)) } ?? .secondaryLabel }
  }
  var diameter: Double = 20 {
    didSet {
      view.diameter = CGFloat(diameter)
      NLMarkDirty(layoutNode.ref)
    }
  }
  var animating = true { didSet { view.animating = animating } }

  override init() throws {
    try super.init()
    view.spinner.color = .secondaryLabel
    view.spinner.startAnimating()
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let indicator = Unmanaged<BusyIndicatorView>.fromOpaque(pointer).takeUnretainedValue()
      let side = Float(indicator.diameter)
      func fit(_ limit: Float, _ mode: NLConstraintMode) -> Float {
        guard limit.isFinite else { return side }
        if mode == NLMeasureExactly { return limit }
        return mode == NLMeasureAtMost ? min(limit, side) : side
      }
      return NLSize(width: fit(width, widthMode), height: fit(height, heightMode))
    }
  }
}
