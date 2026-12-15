internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class SheetAnchor: UIView {
  var changedWindow: (() -> Void)?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    changedWindow?()
  }
}

/// A page sheet whose single detent is the height of the renderer-laid-out content.
private final class CalendarSheetController: UIViewController, UISheetPresentationControllerDelegate {
  let content: UIView
  /// The person swiped the sheet away; UIKit already dismissed it.
  var onSwipeDismiss: ((UIPresentationController) -> Void)?
  /// Escape or the VoiceOver escape gesture: the owner decides whether to close.
  var onEscape: (() -> Void)?
  var sheetLabel = ""

  init(content: UIView) {
    self.content = content
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .pageSheet
  }

  required init?(coder: NSCoder) { nil }

  override func loadView() {
    view = UIView()
    view.accessibilityViewIsModal = true
    view.accessibilityLabel = sheetLabel
    view.addSubview(content)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    content.frame.origin = .zero
  }

  func configureSheet(height: CGFloat, grabber: Bool, dismissible: Bool, cornerRadius: CGFloat) {
    isModalInPresentation = !dismissible
    guard let sheet = sheetPresentationController else { return }
    sheet.delegate = self
    let detent = UISheetPresentationController.Detent.custom(identifier: .init("content")) { context in
      min(height, context.maximumDetentValue)
    }
    sheet.detents = [detent]
    sheet.selectedDetentIdentifier = detent.identifier
    sheet.prefersGrabberVisible = grabber
    sheet.preferredCornerRadius = cornerRadius
    sheet.prefersScrollingExpandsWhenScrolledToEdge = false
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    onSwipeDismiss?(presentationController)
  }

  override func accessibilityPerformEscape() -> Bool {
    guard !isModalInPresentation else { return false }
    onEscape?()
    return true
  }

  override var keyCommands: [UIKeyCommand]? {
    let escape = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escape))
    escape.wantsPriorityOverSystemBehavior = true
    return [escape]
  }

  override var canBecomeFirstResponder: Bool { true }

  @objc private func escape() {
    _ = accessibilityPerformEscape()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    becomeFirstResponder()
    UIAccessibility.post(notification: .screenChanged, argument: nil)
  }
}

/// Presents its children in a bottom sheet. The renderer lays the children out at this host's
/// frame size; the content view moves into the sheet while it is presented and back after.
final class HybridNativeCalendarSheet: HybridNativeCalendarSheetSpec {
  typealias AllowedChildrenType = any View

  private let anchor = SheetAnchor()
  var view: UIView { anchor }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let content = UIView()
  private var presentation: NativePresentation?
  private var scheduled = false

  var open = false
  var label = ""
  var dark = false
  var animatePresentation = true
  var dismissible = true
  var grabber = true
  var sheetColor: Double?
  var backdropColor: Double?
  var sheetCornerRadius: Double = 28
  var returnFocus: (any HybridViewSpec)?
  var onDismiss: (any Callback<(), Void>)?

  override init() throws {
    try super.init()
    anchor.isHidden = true
    anchor.addSubview(content)
    anchor.changedWindow = { [weak self] in
      guard let self else { return }
      if self.anchor.window == nil { self.close(animated: false) }
      else { self.scheduleUpdate() }
    }
  }

  func appendChild(child: any HybridViewSpec) throws {
    content.addSubview(child.view)
    child.parentReference = self
    scheduleUpdate()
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
    content.frame = CGRect(origin: .zero, size: anchor.bounds.size)
    if let controller = presentation?.controller as? CalendarSheetController {
      controller.configureSheet(height: content.bounds.height, grabber: grabber, dismissible: dismissible, cornerRadius: sheetCornerRadius)
    }
    if open { scheduleUpdate() }
  }

  func afterUpdate() { scheduleUpdate() }

  private func scheduleUpdate() {
    guard !scheduled else { return }
    scheduled = true
    DispatchQueue.main.async { [weak self] in
      self?.scheduled = false
      self?.updatePresentation()
    }
  }

  private func updatePresentation() {
    guard open, anchor.window != nil else {
      close(animated: animatePresentation)
      return
    }
    if let session = presentation {
      guard !session.ending, let controller = session.controller as? CalendarSheetController else { return }
      controller.overrideUserInterfaceStyle = dark ? .dark : .light
      controller.view.backgroundColor = sheetColor.map { UIColor(rgba: UInt32($0)) } ?? .systemBackground
      return
    }
    // Wait until the renderer has laid out the content it will present.
    guard content.bounds.height > 0, !content.subviews.isEmpty,
          let presenter = anchor.availablePresenter else { return }
    let controller = CalendarSheetController(content: content)
    controller.sheetLabel = label
    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    controller.loadViewIfNeeded()
    controller.view.backgroundColor = sheetColor.map { UIColor(rgba: UInt32($0)) } ?? .systemBackground
    controller.configureSheet(height: content.bounds.height, grabber: grabber, dismissible: dismissible, cornerRadius: sheetCornerRadius)
    let session = NativePresentation(controller)
    presentation = session
    controller.onSwipeDismiss = { [weak self, weak session] presentationController in
      guard let self, let session, !session.ending else { return }
      session.presentationControllerDidDismiss(presentationController)
      self.didDismiss()
    }
    controller.onEscape = { [weak self] in self?.notifyDismiss() }
    session.onInteractiveDismiss = { [weak self] in self?.notifyDismiss() }
    presenter.present(controller, animated: animatePresentation)
  }

  private func notifyDismiss() {
    do { try onDismiss?.callSync() } catch { UIErrorHandler.report(error) }
  }

  private func close(animated: Bool) {
    presentation?.dismiss(animated: animated) { [weak self] in self?.didDismiss() }
  }

  private func didDismiss() {
    guard presentation != nil else { return }
    anchor.addSubview(content)
    content.frame = CGRect(origin: .zero, size: anchor.bounds.size)
    presentation = nil
    if !open || anchor.window == nil, let target = returnFocus?.view, target.window != nil {
      UIAccessibility.post(notification: .screenChanged, argument: target)
    }
    scheduleUpdate()
  }
}
