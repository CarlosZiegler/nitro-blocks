internal import UIKit

/// The full-screen layer the image viewer presents: a fixed scrim that only fades, the React
/// content (stage first, chrome after) and the image that flies between the thumbnail and the
/// stage. Opening, closing, reversing and the swipe down all run on one spring that captures the
/// state on screen when it starts, so any interruption continues from where things are.
final class MediaViewerController: UIViewController, UIGestureRecognizerDelegate {
  enum Phase { case closed, opening, open, dragging, closing }

  let content: UIView
  private let scrim = UIView()
  private let flight = UIImageView()
  private let spring = MediaSpring()
  private(set) var phase: Phase = .closed
  /// Set before the controller is on screen. The first layout starts the flight, so the first
  /// draw is the thumbnail frame rather than the settled full-screen image.
  private var armedOpen = false
  private weak var previewZoom: ZoomImageScrollView?
  private var transition: Transition?
  private weak var hiddenSource: UIView?
  private weak var closingSource: UIView?
  private var reopenAfterClose = false
  private var dismissPan: UIPanGestureRecognizer?
  private var dragReturn: DragPose?
  private var dragOffset = CGPoint.zero

  var scrimColor: UIColor = .black { didSet { scrim.backgroundColor = scrimColor } }
  var reducedMotion = false {
    didSet {
      if reducedMotion, dragReturn != nil {
        spring.set(1)
        dragReturn = nil
      }
    }
  }
  var springDuration = 0.45
  var springDamping = 1.0
  var label = ""
  var currentImageStatus = "" {
    didSet {
      if currentImageStatus == "error", let previewZoom, currentZoom() === previewZoom {
        clearPreview()
      }
    }
  }
  /// The thumbnail of the current image, read when a transition starts.
  var source: (() -> UIView?)?
  var onDismissRequest: ((ViewerDismissReason) -> Void)?
  var onPresented: (() -> Void)?
  var onDismissed: (() -> Void)?

  /// Everything a transition interpolates, from its start (0) to its end (1).
  private struct Transition {
    var flies: Bool
    var fromFrame: CGRect
    var toFrame: CGRect
    var fromRadius: CGFloat
    var toRadius: CGFloat
    var fromScrim: CGFloat
    var toScrim: CGFloat
    var fromChrome: CGFloat
    var toChrome: CGFloat
    var fromStage: CGFloat
    var toStage: CGFloat
    var fromScale: CGFloat
    var toScale: CGFloat
    /// Explicit flight alpha endpoints so a still fade (reduced motion) can be interrupted and
    /// resumed from its current opacity rather than jumping at render(0).
    var fromFlightAlpha: CGFloat
    var toFlightAlpha: CGFloat
    var opening: Bool
  }

  private struct DragPose {
    let transform: CGAffineTransform
    let scrim: CGFloat
    let chrome: CGFloat
  }

  init(content: UIView) {
    self.content = content
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .overFullScreen
    modalPresentationCapturesStatusBarAppearance = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { nil }

  override func loadView() {
    let root = ViewerRootView()
    root.escape = { [weak self] in self?.requestDismiss(.escape) }
    view = root
    view.backgroundColor = .clear
    view.accessibilityViewIsModal = true
    scrim.backgroundColor = scrimColor
    scrim.alpha = 0
    scrim.isAccessibilityElement = false
    scrim.accessibilityElementsHidden = true
    scrim.isUserInteractionEnabled = false
    view.addSubview(scrim)
    view.addSubview(content)
    flight.contentMode = .scaleAspectFill
    flight.clipsToBounds = true
    flight.isHidden = true
    flight.isUserInteractionEnabled = false
    flight.isAccessibilityElement = false
    view.addSubview(flight)
    let pan = UIPanGestureRecognizer(target: self, action: #selector(panned(_:)))
    pan.delegate = self
    pan.maximumNumberOfTouches = 1
    view.addGestureRecognizer(pan)
    dismissPan = pan
    spring.onChange = { [weak self] value in self?.render(value) }
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    scrim.frame = view.bounds
    // React laid the content out for the window size; keep it pinned to the root.
    content.frame.origin = .zero
    guard armedOpen, view.window != nil, view.bounds.width > 1 else { return }
    // Converting the thumbnail needs both views in a window. Wait for that layout.
    if !reducedMotion, let source = source?(), source.window == nil { return }
    armedOpen = false
    open()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    (view as? ViewerRootView)?.becomeFirstResponder()
  }

  private var stage: UIView? { content.subviews.first }
  private var chrome: [UIView] { Array(content.subviews.dropFirst()) }

  // MARK: Finding views

  /// The zoom view of the page closest to the middle of the screen.
  private func currentZoom() -> ZoomImageScrollView? {
    guard let stage else { return nil }
    var best: (ZoomImageScrollView, CGFloat)?
    var queue = [stage]
    let center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
    while !queue.isEmpty {
      let next = queue.removeFirst()
      if let zoom = next as? ZoomImageScrollView, zoom.window != nil {
        let frame = zoom.convert(zoom.bounds, to: view)
        let distance = abs(frame.midX - center.x)
        if best == nil || distance < best!.1 { best = (zoom, distance) }
        continue
      }
      queue.append(contentsOf: next.subviews)
    }
    return best?.0
  }

  /// The source view's frame in this controller, when it is on screen.
  private func sourceFrame(_ source: UIView?) -> CGRect? {
    guard let source, source.window != nil, !source.isHidden else { return nil }
    let frame = source.convert(source.bounds, to: view)
    guard frame.width > 1, frame.height > 1, frame.intersects(view.bounds) else { return nil }
    return frame
  }

  private static func image(in source: UIView) -> UIImage? {
    var queue = [source]
    while !queue.isEmpty {
      let next = queue.removeFirst()
      if let imageView = next as? UIImageView, let image = imageView.image, imageView.bounds.width > 1 { return image }
      queue.append(contentsOf: next.subviews)
    }
    // No image view inside: draw the thumbnail as it looks now.
    let renderer = UIGraphicsImageRenderer(bounds: source.bounds)
    return renderer.image { _ in source.drawHierarchy(in: source.bounds, afterScreenUpdates: false) }
  }

  private static func cornerRadius(of source: UIView) -> CGFloat {
    var radius = source.layer.cornerRadius
    var queue = source.subviews
    var depth = 0
    while !queue.isEmpty, depth < 3 {
      depth += 1
      var nextLevel: [UIView] = []
      for view in queue {
        radius = max(radius, view.frame.size == source.bounds.size ? view.layer.cornerRadius : 0)
        nextLevel.append(contentsOf: view.subviews)
      }
      queue = nextLevel
    }
    return radius
  }

  private func landingFrame(for size: CGSize) -> CGRect {
    let zoom = currentZoom()
    let zoomFrame = zoom.map { $0.convert($0.bounds, to: view) }
    if let zoom, let zoomFrame, zoomFrame.width > 1, zoomFrame.height > 1,
       abs(zoomFrame.midX - view.bounds.midX) < zoomFrame.width / 2 {
      let imageBounds = zoom.imageView.bounds
      if zoom.displayedImage != nil, imageBounds.width > 1, imageBounds.height > 1 {
        return zoom.imageView.convert(imageBounds, to: view)
      }
      let fitted = ZoomImageScrollView.fit(zoom.displayedImage?.size ?? size, in: zoomFrame.size)
      return CGRect(
        x: zoomFrame.midX - fitted.width / 2, y: zoomFrame.midY - fitted.height / 2,
        width: fitted.width, height: fitted.height)
    }
    let viewport = stage.map { $0.convert($0.bounds, to: view) } ?? view.bounds
    let box = viewport.isEmpty ? view.bounds : viewport
    let fitted = ZoomImageScrollView.fit(size, in: box.size)
    return CGRect(
      x: box.midX - fitted.width / 2, y: box.midY - fitted.height / 2,
      width: fitted.width, height: fitted.height)
  }

  // MARK: Transitions

  /// Hide the settled image and chrome before the window can draw them.
  func armOpen() {
    armedOpen = true
    concealSettledContent()
  }

  func disarm() { armedOpen = false }

  /// Starts the flight if layout did not already. Safe to call from the present completion.
  func openIfArmed() {
    guard armedOpen else { return }
    armedOpen = false
    open()
  }

  func concealSettledContent() {
    loadViewIfNeeded()
    stage?.alpha = 0
    for bar in chrome { bar.alpha = 0 }
    scrim.alpha = 0
  }

  /// Show: the image grows from the thumbnail, or the content fades in with reduced motion.
  func open() {
    loadViewIfNeeded()
    if content.superview !== view { view.insertSubview(content, aboveSubview: scrim) }
    view.layoutIfNeeded()
    switch phase {
    case .open, .opening, .dragging: return
    case .closing:
      // Reversing can reuse the flight only for the same thumbnail.
      reopenAfterClose = closingSource !== source?()
      if !reopenAfterClose { reverseToOpen() }
      return
    case .closed: break
    }
    phase = .opening
    let source = source?()
    let snapshot = source.flatMap(Self.image(in:))
    // Reduced motion has no shared-element travel. The same snapshot still fades in at the fitted
    // frame, so the stage's loading copy never takes the first frames.
    let origin = reducedMotion ? nil : sourceFrame(source)
    if let source, let snapshot, reducedMotion || origin != nil {
      let fitted = landingFrame(for: snapshot.size)
      let from = origin ?? fitted
      flight.image = snapshot
      flight.alpha = reducedMotion ? 0 : 1
      if reducedMotion {
        // The still snapshot sits on the fitted frame, not on the thumbnail. Hiding the
        // source would leave a hole in the gallery for the whole fade.
        source.layer.removeAnimation(forKey: "opacity")
        source.alpha = 1
      } else {
        hide(source)
      }
      begin(Transition(
        flies: true, fromFrame: from, toFrame: fitted,
        fromRadius: reducedMotion ? 0 : Self.cornerRadius(of: source), toRadius: 0,
        fromScrim: 0, toScrim: 1, fromChrome: 0, toChrome: 1,
        fromStage: 0, toStage: 0, fromScale: 1, toScale: 1,
        fromFlightAlpha: reducedMotion ? 0 : 1, toFlightAlpha: 1, opening: true), velocity: 0)
    } else {
      begin(Transition(
        flies: false, fromFrame: .zero, toFrame: .zero, fromRadius: 0, toRadius: 0, fromScrim: 0, toScrim: 1,
        fromChrome: 0, toChrome: 1, fromStage: 0, toStage: 1, fromScale: reducedMotion ? 1 : 0.96, toScale: 1,
        fromFlightAlpha: 1, toFlightAlpha: 1, opening: true), velocity: 0)
    }
  }

  /// Close: the current image returns to its thumbnail; without one on screen it fades away.
  /// `velocity` (points per second along the path) continues a released drag.
  func close(velocity: CGFloat = 0) {
    reopenAfterClose = false
    guard isViewLoaded else {
      finishClose()
      return
    }
    switch phase {
    case .closed:
      // A dismiss before the first layout cancels the armed entrance.
      armedOpen = false
      return
    case .closing: return
    case .opening:
      closingSource = hiddenSource ?? source?()
      reverseToClose()
      return
    case .open, .dragging: break
    }
    stopDragReturn()
    phase = .closing
    let stage = self.stage
    let scrimNow = scrim.alpha
    let chromeNow = chrome.first?.alpha ?? 1
    let thumbnail = source?()
    closingSource = thumbnail
    let target = reducedMotion ? nil : sourceFrame(thumbnail)
    if let zoom = currentZoom(), let image = zoom.displayedImage, let target {
      let from = zoom.imageView.convert(zoom.imageView.bounds, to: view)
      flight.image = image
      stage?.alpha = 0
      resetStage()
      hide(thumbnail)
      let distance = max(hypot(from.midX - target.midX, from.midY - target.midY), 1)
      begin(Transition(
        flies: true, fromFrame: from, toFrame: target, fromRadius: 0,
        toRadius: thumbnail.map(Self.cornerRadius(of:)) ?? 0, fromScrim: scrimNow, toScrim: 0,
        fromChrome: chromeNow, toChrome: 0, fromStage: 0, toStage: 0, fromScale: 1, toScale: 1,
        fromFlightAlpha: 1, toFlightAlpha: 1, opening: false),
        velocity: velocity / distance)
    } else {
      let scale = stage.map { $0.transform.a } ?? 1
      begin(Transition(
        flies: false, fromFrame: .zero, toFrame: .zero, fromRadius: 0, toRadius: 0, fromScrim: scrimNow, toScrim: 0,
        fromChrome: chromeNow, toChrome: 0, fromStage: stage?.alpha ?? 1, toStage: 0,
        fromScale: scale, toScale: reducedMotion ? scale : scale * 0.94,
        fromFlightAlpha: 1, toFlightAlpha: 1, opening: false),
        velocity: 0)
    }
  }

  private func reverseToOpen() {
    guard let current = transition else { return }
    phase = .opening
    let state = presentationState()
    if current.flies {
      let wasStill = current.fromFrame.equalTo(current.toFrame)
      if wasStill {
        // The open was a still fade (reduced motion). Resume the fade in place from the current
        // flight opacity rather than restarting a shared-element travel.
        let still = state.frame
        begin(Transition(
          flies: true, fromFrame: still, toFrame: still, fromRadius: state.radius, toRadius: state.radius,
          fromScrim: state.scrim, toScrim: 1, fromChrome: state.chrome, toChrome: 1, fromStage: 0, toStage: 0,
          fromScale: 1, toScale: 1, fromFlightAlpha: state.flightAlpha, toFlightAlpha: 1, opening: true),
          velocity: 0)
      } else {
        let size = flight.image?.size ?? view.bounds.size
        begin(Transition(
          flies: true, fromFrame: state.frame, toFrame: landingFrame(for: size), fromRadius: state.radius, toRadius: 0,
          fromScrim: state.scrim, toScrim: 1, fromChrome: state.chrome, toChrome: 1, fromStage: 0, toStage: 0,
          fromScale: 1, toScale: 1, fromFlightAlpha: state.flightAlpha, toFlightAlpha: 1, opening: true),
          velocity: 0)
      }
    } else {
      begin(Transition(
        flies: false, fromFrame: .zero, toFrame: .zero, fromRadius: 0, toRadius: 0, fromScrim: state.scrim, toScrim: 1,
        fromChrome: state.chrome, toChrome: 1, fromStage: state.stage, toStage: 1, fromScale: state.scale, toScale: 1,
        fromFlightAlpha: 1, toFlightAlpha: 1, opening: true), velocity: 0)
    }
  }

  private func reverseToClose() {
    guard let current = transition else { return }
    phase = .closing
    let state = presentationState()
    if current.flies {
      let wasStill = current.fromFrame.equalTo(current.toFrame)
      if wasStill {
        // Interrupting a still fade (reduced motion) leaves the image where it is and only
        // inverts its opacity from the current value. A shared-element move here would make the
        // image slide across the screen because Reduce Motion has no landing frame to aim at.
        let still = state.frame
        begin(Transition(
          flies: true, fromFrame: still, toFrame: still, fromRadius: state.radius, toRadius: state.radius,
          fromScrim: state.scrim, toScrim: 0, fromChrome: state.chrome, toChrome: 0, fromStage: 0, toStage: 0,
          fromScale: 1, toScale: 1, fromFlightAlpha: state.flightAlpha, toFlightAlpha: 0, opening: false),
          velocity: 0)
      } else {
        let target = sourceFrame(source?()) ?? current.fromFrame
        begin(Transition(
          flies: true, fromFrame: state.frame, toFrame: target, fromRadius: state.radius, toRadius: current.fromRadius,
          fromScrim: state.scrim, toScrim: 0, fromChrome: state.chrome, toChrome: 0, fromStage: 0, toStage: 0,
          fromScale: 1, toScale: 1, fromFlightAlpha: state.flightAlpha, toFlightAlpha: state.flightAlpha,
          opening: false), velocity: 0)
      }
    } else {
      begin(Transition(
        flies: false, fromFrame: .zero, toFrame: .zero, fromRadius: 0, toRadius: 0, fromScrim: state.scrim, toScrim: 0,
        fromChrome: state.chrome, toChrome: 0, fromStage: state.stage, toStage: 0, fromScale: state.scale,
        toScale: state.scale, fromFlightAlpha: 1, toFlightAlpha: 1, opening: false), velocity: 0)
    }
  }

  private func presentationState() -> (frame: CGRect, radius: CGFloat, scrim: CGFloat, chrome: CGFloat, stage: CGFloat, scale: CGFloat, flightAlpha: CGFloat) {
    (flight.frame, flight.layer.cornerRadius, scrim.alpha, chrome.first?.alpha ?? 0, stage?.alpha ?? 0, stage?.transform.a ?? 1, flight.alpha)
  }

  private func begin(_ next: Transition, velocity: CGFloat) {
    transition = next
    flight.isHidden = !next.flies
    render(0)
    // Leaving uses a shorter, fully damped spring: exits get out of the way faster than entrances.
    let duration = next.opening ? springDuration : springDuration * 0.8
    let damping = next.opening ? springDamping : max(springDamping, 1)
    spring.animate(from: 0, to: 1, velocity: velocity, duration: reducedMotion ? min(duration, 0.25) : duration, dampingRatio: damping) {
      [weak self] in self?.arrived()
    }
  }

  private func render(_ progress: CGFloat) {
    let p = progress
    let clamped = min(max(p, 0), 1)
    func mix(_ a: CGFloat, _ b: CGFloat, _ t: CGFloat) -> CGFloat { a + (b - a) * t }
    if let from = dragReturn {
      let scale = mix(from.transform.a, 1, clamped)
      let transform = CGAffineTransform(translationX: from.transform.tx * (1 - clamped), y: from.transform.ty * (1 - clamped))
        .scaledBy(x: scale, y: scale)
      applyDragPose(DragPose(transform: transform, scrim: mix(from.scrim, 1, clamped), chrome: mix(from.chrome, 1, clamped)))
      return
    }
    guard let transition else { return }
    scrim.alpha = mix(transition.fromScrim, transition.toScrim, clamped)
    for bar in chrome { bar.alpha = mix(transition.fromChrome, transition.toChrome, clamped) }
    if transition.flies {
      let from = transition.fromFrame
      let to = transition.toFrame
      flight.frame = CGRect(
        x: mix(from.minX, to.minX, p), y: mix(from.minY, to.minY, p),
        width: max(mix(from.width, to.width, p), 1), height: max(mix(from.height, to.height, p), 1))
      flight.layer.cornerRadius = max(mix(transition.fromRadius, transition.toRadius, clamped), 0)
      // Each transition names its own flight alpha endpoints: moving ones stay opaque at 1→1,
      // still fades go 0→1 on open and current→0 on close so an interruption resumes smoothly.
      flight.alpha = mix(transition.fromFlightAlpha, transition.toFlightAlpha, clamped)
      // The fitted image stays hidden until the flight arrives. Leaving it at alpha 1 draws the
      // final frame underneath the growing snapshot.
      stage?.alpha = mix(transition.fromStage, transition.toStage, clamped)
    } else if let stage {
      stage.alpha = mix(transition.fromStage, transition.toStage, clamped)
      let scale = mix(transition.fromScale, transition.toScale, p)
      stage.transform = CGAffineTransform(translationX: stage.transform.tx, y: stage.transform.ty).scaledBy(x: scale, y: scale)
    }
  }

  private func arrived() {
    guard let transition else { return }
    if transition.opening {
      phase = .open
      resetStage()
      if transition.flies, let zoom = currentZoom(), let snapshot = flight.image,
         zoom.image == nil, currentImageStatus != "error" {
        // Put the thumbnail in the page itself so the pager and zoom own it during loading.
        // The zoom view covers the loading indicator while it displays the preview.
        if previewZoom !== zoom { clearPreview() }
        zoom.showPreview(snapshot, background: scrimColor)
        previewZoom = zoom
      }
      stage?.alpha = 1
      clearFlight()
      self.transition = nil
      restoreSource()
      UIAccessibility.post(notification: .screenChanged, argument: label.isEmpty ? nil : label)
      onPresented?()
    } else {
      finishClose()
    }
  }

  private func finishClose() {
    phase = .closed
    transition = nil
    dragReturn = nil
    spring.stop()
    let source = hiddenSource
    restoreSource()
    clearFlight()
    clearPreview()
    resetStage()
    // Keep the full image hidden until the content has left this window. Restoring alpha while
    // the controller is still up pops the settled frame at the end of the close.
    concealSettledContent()
    closingSource = nil
    if reopenAfterClose {
      reopenAfterClose = false
      open()
      return
    }
    onDismissed?()
    stage?.alpha = 1
    for bar in chrome { bar.alpha = 1 }
    if let source { UIAccessibility.post(notification: .layoutChanged, argument: source) }
  }

  private func clearPreview() {
    previewZoom?.showPreview(nil)
    previewZoom = nil
  }

  private func clearFlight() {
    flight.isHidden = true
    flight.image = nil
    flight.alpha = 1
  }

  private func resetStage() {
    stage?.transform = .identity
  }

  private func hide(_ source: UIView?) {
    guard let source, hiddenSource !== source else { return }
    restoreSource()
    // A press highlight may still be fading the thumbnail back in; hide it now.
    source.layer.removeAnimation(forKey: "opacity")
    source.alpha = 0
    hiddenSource = source
  }

  private func restoreSource() {
    hiddenSource?.alpha = 1
    hiddenSource = nil
  }

  private func requestDismiss(_ reason: ViewerDismissReason, velocity: CGFloat = 0) {
    guard phase == .open || phase == .opening || phase == .dragging else { return }
    close(velocity: velocity)
    onDismissRequest?(reason)
  }

  // MARK: Swipe to dismiss

  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === dismissPan, let pan = dismissPan else { return true }
    guard phase == .open, let stage else { return false }
    let velocity = pan.velocity(in: view)
    guard velocity.y > abs(velocity.x) * 1.2 else { return false }
    if currentZoom()?.isZoomed == true { return false }
    // Only drags that start on the stage, not on the chrome's controls.
    let point = pan.location(in: view)
    guard let hit = view.hitTest(point, with: nil), hit.isDescendant(of: stage) else { return false }
    return true
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    gestureRecognizer === dismissPan && other.view is UIScrollView
  }

  @objc private func panned(_ pan: UIPanGestureRecognizer) {
    guard let stage else { return }
    let height = max(view.bounds.height, 1)
    let translation = pan.translation(in: view)
    switch pan.state {
    case .began:
      if dragReturn != nil {
        dragOffset = CGPoint(x: stage.transform.tx - translation.x * 0.5, y: stage.transform.ty - translation.y)
      } else {
        dragOffset = .zero
      }
      stopDragReturn()
      phase = .dragging
      stage.layer.removeAnimation(forKey: "opacity")
      clearFlight()
      // The pager must not page while the image is being dragged away.
      for case let scroll as UIScrollView in allScrollViews(in: stage) where scroll.panGestureRecognizer.isEnabled {
        scroll.panGestureRecognizer.isEnabled = false
        scroll.panGestureRecognizer.isEnabled = true
      }
    case .changed:
      guard phase == .dragging else { return }
      let y = max(translation.y + dragOffset.y, 0)
      let x = y > 0 ? translation.x * 0.5 + dragOffset.x : 0
      let progress = min(y / (height * 0.45), 1)
      let scale = 1 - progress * 0.25
      let transform = reducedMotion ? .identity : CGAffineTransform(translationX: x, y: y).scaledBy(x: scale, y: scale)
      applyDragPose(DragPose(transform: transform, scrim: 1 - progress, chrome: max(0, 1 - progress * 2.5)))
    case .ended, .cancelled, .failed:
      guard phase == .dragging else { return }
      let velocity = pan.velocity(in: view).y
      let distance = translation.y
      phase = .open
      if pan.state == .ended, distance > 0, (distance > height * 0.12 && velocity >= 0) || velocity > 900 {
        requestDismiss(.swipe, velocity: velocity)
      } else {
        returnFromDrag(stage)
      }
    default:
      break
    }
  }

  private func applyDragPose(_ pose: DragPose) {
    stage?.transform = pose.transform
    scrim.alpha = pose.scrim
    for bar in chrome { bar.alpha = pose.chrome }
  }

  private func returnFromDrag(_ stage: UIView) {
    if reducedMotion {
      applyDragPose(DragPose(transform: .identity, scrim: 1, chrome: 1))
      return
    }
    dragReturn = DragPose(transform: stage.transform, scrim: scrim.alpha, chrome: chrome.first?.alpha ?? 1)
    spring.animate(from: 0, to: 1, velocity: 0, duration: min(springDuration * 0.8, 0.3), dampingRatio: 1) {
      [weak self] in self?.dragReturn = nil
    }
  }

  private func stopDragReturn() {
    guard dragReturn != nil else { return }
    spring.stop()
    dragReturn = nil
  }

  private func allScrollViews(in root: UIView) -> [UIScrollView] {
    var result: [UIScrollView] = []
    var queue = [root]
    while !queue.isEmpty {
      let next = queue.removeFirst()
      if let scroll = next as? UIScrollView, !(scroll is ZoomImageScrollView) { result.append(scroll) }
      queue.append(contentsOf: next.subviews)
    }
    return result
  }
}

/// The viewer's root: escape on a hardware keyboard and VoiceOver's escape gesture close it.
final class ViewerRootView: UIView {
  var escape: (() -> Void)?

  override var canBecomeFirstResponder: Bool { true }

  override var keyCommands: [UIKeyCommand]? {
    let command = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(handleEscape))
    command.wantsPriorityOverSystemBehavior = true
    return [command]
  }

  @objc private func handleEscape() { escape?() }

  override func accessibilityPerformEscape() -> Bool {
    escape?()
    return true
  }
}
