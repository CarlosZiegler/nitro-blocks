internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class ViewerAnchor: UIView {
  var changedWindow: (() -> Void)?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    changedWindow?()
  }
}

/// Hosts the viewer's React content off screen and presents it full screen on `present()`.
final class HybridNativeMediaViewer: HybridNativeMediaViewerSpec {
  typealias AllowedChildrenType = any View

  private let anchor = ViewerAnchor()
  var view: UIView { anchor }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let content = UIView()
  private lazy var controller: MediaViewerController = makeController()
  private var wantsPresented = false

  var sourceView: (any HybridViewSpec)?
  var scrimColor: Double = 0 {
    didSet { controller.scrimColor = UIColor(rgba: UInt32(truncatingIfNeeded: Int64(scrimColor))) }
  }
  var dark = false { didSet { controller.overrideUserInterfaceStyle = dark ? .dark : .light } }
  var reducedMotion = false { didSet { controller.reducedMotion = reducedMotion } }
  var springDuration: Double = 0.45 { didSet { controller.springDuration = springDuration } }
  var springDamping: Double = 1 { didSet { controller.springDamping = springDamping } }
  var accessibilityText = "" { didSet { controller.label = accessibilityText } }
  var currentImageStatus = "" { didSet { controller.currentImageStatus = currentImageStatus } }
  var onDismissRequest: (any Callback<(ViewerDismissReason), Void>)?
  var onPresented: (any Callback<(), Void>)?
  var onDismissed: (any Callback<(), Void>)?

  override init() throws {
    try super.init()
    anchor.isHidden = true
    anchor.isUserInteractionEnabled = false
    anchor.addSubview(content)
    anchor.changedWindow = { [weak self] in
      guard let self, self.anchor.window == nil else { return }
      // The screen holding the viewer went away: tear the presentation down without motion.
      self.tearDown()
    }
  }

  private func makeController() -> MediaViewerController {
    let controller = MediaViewerController(content: content)
    controller.source = { [weak self] in self?.sourceView?.view }
    controller.onDismissRequest = { [weak self] reason in
      guard let callback = self?.onDismissRequest else { return }
      do { try callback.callSync(reason) } catch { UIErrorHandler.report(error) }
    }
    controller.onPresented = { [weak self] in
      guard let callback = self?.onPresented else { return }
      do { try callback.callSync() } catch { UIErrorHandler.report(error) }
    }
    controller.onDismissed = { [weak self] in self?.didClose() }
    return controller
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
    anchor.frame = CGRect(x: frame.x, y: frame.y, width: frame.width, height: frame.height)
    content.bounds.size = anchor.bounds.size
    content.frame.origin = .zero
    if wantsPresented, controller.presentingViewController == nil { schedulePresent() }
  }

  func present() throws {
    wantsPresented = true
    if controller.presentingViewController != nil {
      controller.open()
    } else {
      schedulePresent()
    }
  }

  func dismiss() throws {
    wantsPresented = false
    guard controller.presentingViewController != nil else {
      controller.disarm()
      // Closed before it was shown: nothing to animate.
      DispatchQueue.main.async { [weak self] in
        guard let self, !self.wantsPresented, let callback = self.onDismissed else { return }
        do { try callback.callSync() } catch { UIErrorHandler.report(error) }
      }
      return
    }
    controller.close()
  }

  private var scheduled = false

  /// Present after the renderer laid the content out at the window size.
  private func schedulePresent() {
    guard !scheduled else { return }
    scheduled = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.scheduled = false
      guard self.wantsPresented, self.controller.presentingViewController == nil, self.content.bounds.width > 0,
        let presenter = self.anchor.availablePresenter
      else { return }
      self.controller.view.frame = presenter.view.window?.bounds ?? presenter.view.bounds
      // Conceal before present. The first layout starts the flight, so the window never draws
      // the settled image or the chrome copy ahead of the thumbnail.
      self.controller.armOpen()
      presenter.present(self.controller, animated: false) { [weak self] in
        guard let self else { return }
        // Closed while the presentation was completing: nothing opened, so leave at once.
        guard self.wantsPresented else {
          self.controller.disarm()
          return self.didClose()
        }
        self.controller.openIfArmed()
      }
    }
  }

  private func didClose() {
    controller.presentingViewController?.dismiss(animated: false)
    // Keep the content with the anchor so React can keep updating or unmount it.
    if content.superview !== anchor { anchor.addSubview(content) }
    content.frame.origin = .zero
    guard let callback = onDismissed else { return }
    do { try callback.callSync() } catch { UIErrorHandler.report(error) }
  }

  private func tearDown() {
    wantsPresented = false
    guard controller.presentingViewController != nil else { return }
    controller.presentingViewController?.dismiss(animated: false)
    if content.superview !== anchor { anchor.addSubview(content) }
  }
}
