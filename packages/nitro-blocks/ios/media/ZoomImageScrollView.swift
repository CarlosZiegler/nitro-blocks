internal import UIKit

/// One zoomable image on `UIScrollView`'s own zoom: pinch with rubber band past the limits, pan
/// inside the image's bounds, double tap to zoom to the tapped point and back. At the fitted
/// scale it does not scroll, so a horizontal drag reaches the pager and a vertical one reaches
/// the viewer's dismiss gesture; zoomed in, it hands the drag to the pager at the image's edge.
final class ZoomImageScrollView: UIScrollView, UIScrollViewDelegate {
  let imageView = UIImageView()
  var image: UIImage? {
    didSet {
      guard image !== oldValue else { return }
      let previousPreview = preview
      preview = nil
      backgroundColor = nil
      imageView.image = image
      if let previousPreview, let image,
         Self.fit(previousPreview.size, in: bounds.size) == Self.fit(image.size, in: bounds.size) {
        return
      }
      configure()
    }
  }
  private var preview: UIImage?
  var displayedImage: UIImage? { image ?? preview }

  func showPreview(_ image: UIImage?, background: UIColor? = nil) {
    guard self.image == nil, preview !== image else { return }
    preview = image
    backgroundColor = background
    imageView.image = image
    configure()
  }

  var maxZoom: CGFloat = 4 { didSet { maximumZoomScale = max(maxZoom, 1) } }
  var doubleTapZoom: CGFloat = 2.5
  var reducedMotion = false
  var springDuration = 0.3
  var springDamping = 0.86
  var alt = "" { didSet { updateAccessibility() } }
  var zoomInLabel = "" { didSet { updateAccessibility() } }
  var zoomOutLabel = "" { didSet { updateAccessibility() } }
  var onZoomChange: ((CGFloat) -> Void)?
  var onSingleTap: (() -> Void)?

  private var configuredSize: CGSize = .zero

  /// Zoomed past the fitted scale, so drags pan the image instead of paging or dismissing.
  var isZoomed: Bool { zoomScale > minimumZoomScale + 0.01 }

  override init(frame: CGRect) {
    super.init(frame: frame)
    delegate = self
    showsHorizontalScrollIndicator = false
    showsVerticalScrollIndicator = false
    decelerationRate = .fast
    contentInsetAdjustmentBehavior = .never
    bouncesZoom = true
    alwaysBounceVertical = false
    alwaysBounceHorizontal = false
    minimumZoomScale = 1
    maximumZoomScale = maxZoom
    imageView.contentMode = .scaleAspectFit
    imageView.isAccessibilityElement = false
    addSubview(imageView)

    let doubleTap = UITapGestureRecognizer(target: self, action: #selector(doubleTapped(_:)))
    doubleTap.numberOfTapsRequired = 2
    addGestureRecognizer(doubleTap)
    let singleTap = UITapGestureRecognizer(target: self, action: #selector(singleTapped))
    singleTap.require(toFail: doubleTap)
    addGestureRecognizer(singleTap)
    updateAccessibility()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ZoomImageScrollView is created in code.")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if bounds.size != configuredSize { configure() }
  }

  /// Fit the image in the bounds at scale 1. A new image or a new size resets the zoom.
  private func configure() {
    configuredSize = bounds.size
    zoomScale = 1
    guard bounds.width > 0, bounds.height > 0 else { return }
    let fitted = Self.fit(displayedImage?.size ?? bounds.size, in: bounds.size)
    imageView.frame = CGRect(origin: .zero, size: fitted)
    contentSize = fitted
    centerContent()
    isScrollEnabled = false
  }

  static func fit(_ size: CGSize, in box: CGSize) -> CGSize {
    guard size.width > 0, size.height > 0 else { return box }
    let scale = min(box.width / size.width, box.height / size.height)
    return CGSize(width: size.width * scale, height: size.height * scale)
  }

  /// Insets that keep an image smaller than the viewport centered while it zooms.
  private func centerContent() {
    let horizontal = max((bounds.width - contentSize.width) / 2, 0)
    let vertical = max((bounds.height - contentSize.height) / 2, 0)
    contentInset = UIEdgeInsets(top: vertical, left: horizontal, bottom: vertical, right: horizontal)
  }

  func viewForZooming(in scrollView: UIScrollView) -> UIView? { imageView }

  func scrollViewDidZoom(_ scrollView: UIScrollView) {
    centerContent()
    isScrollEnabled = isZoomed
  }

  func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
    isScrollEnabled = isZoomed
    onZoomChange?(scale)
  }

  func resetZoom(animated: Bool) {
    guard isZoomed else { return }
    setZoom(minimumZoomScale, around: nil, animated: animated)
  }

  @objc private func doubleTapped(_ recognizer: UITapGestureRecognizer) {
    guard displayedImage != nil else { return }
    if isZoomed {
      setZoom(minimumZoomScale, around: nil, animated: true)
    } else {
      setZoom(min(max(doubleTapZoom, 1), maximumZoomScale), around: recognizer.location(in: imageView), animated: true)
    }
  }

  @objc private func singleTapped() {
    onSingleTap?()
  }

  /// Zoom to `scale`, keeping `point` (in image view coordinates) under the finger when given.
  private func setZoom(_ scale: CGFloat, around point: CGPoint?, animated: Bool) {
    let animate = animated && !reducedMotion && window != nil
    let change = {
      if let point {
        let size = CGSize(width: self.bounds.width / scale, height: self.bounds.height / scale)
        self.zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: false)
      } else {
        self.setZoomScale(scale, animated: false)
      }
      self.centerContent()
    }
    if animate {
      UIView.animate(
        withDuration: springDuration, delay: 0, usingSpringWithDamping: CGFloat(springDamping), initialSpringVelocity: 0,
        options: [.beginFromCurrentState, .allowUserInteraction], animations: change
      ) { _ in
        self.isScrollEnabled = self.isZoomed
      }
    } else {
      change()
      isScrollEnabled = isZoomed
    }
    onZoomChange?(scale)
  }

  /// VoiceOver's double tap must not reach the tap that hides the chrome it navigates.
  override func accessibilityActivate() -> Bool { true }

  private func updateAccessibility() {
    isAccessibilityElement = true
    accessibilityLabel = alt.isEmpty ? nil : alt
    accessibilityTraits = .image
    var actions: [UIAccessibilityCustomAction] = []
    if !zoomInLabel.isEmpty {
      actions.append(UIAccessibilityCustomAction(name: zoomInLabel) { [weak self] _ in
        guard let self, self.displayedImage != nil else { return false }
        let next = min(self.zoomScale * 1.5, self.maximumZoomScale)
        guard next > self.zoomScale + 0.01 else { return false }
        self.setZoom(next, around: CGPoint(x: self.imageView.bounds.midX, y: self.imageView.bounds.midY), animated: true)
        return true
      })
    }
    if !zoomOutLabel.isEmpty {
      actions.append(UIAccessibilityCustomAction(name: zoomOutLabel) { [weak self] _ in
        guard let self, self.isZoomed else { return false }
        self.setZoom(max(self.zoomScale / 1.5, self.minimumZoomScale), around: nil, animated: true)
        return true
      })
    }
    accessibilityCustomActions = actions
  }
}
