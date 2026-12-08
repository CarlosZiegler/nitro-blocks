internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class DialogAnchor: UIView {
  var changedWindow: (() -> Void)?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    changedWindow?()
  }
}

/// A custom dialog that owns its transition. UIKit presents it without animation; the overlay and
/// the panel then share one spring. The overlay is a separate layer that only fades, while the
/// panel fades, scales and rises. Closing during the entrance reverses from the current value.
private final class DialogContentController: CancellablePresentation, OwnedTransition {
  let content: UIView
  let scrim = PresentationScrim()
  var motion = DialogContentController.defaultMotion
  var animates = true
  var onScrimPress: (() -> Void)?
  var placementInsets: DialogPlacementInsets?
  var panelSize = CGSize.zero

  private let panelArea = UILayoutGuide()

  private let spring = PresentationSpring()
  private(set) var isLeaving = false
  private var exitCompletion: (() -> Void)?

  static let defaultMotion = PresentationMotion(
    enterDuration: 0.3, enterDampingRatio: 0.86, exitDuration: 0.225, exitDampingRatio: 1,
    scale: 0.96, offset: 8, reduced: false
  )

  init(content: UIView) {
    self.content = content
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .overFullScreen
    spring.onChange = { [weak self] in self?.render($0) }
  }

  required init?(coder: NSCoder) { nil }

  override func loadView() {
    view = backdrop
    view.backgroundColor = .clear
    view.accessibilityViewIsModal = true
    scrim.frame = view.bounds
    scrim.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    scrim.onPress = { [weak self] in self?.onScrimPress?() }
    view.addSubview(scrim)
    view.addSubview(content)
    view.addLayoutGuide(panelArea)
    let safeArea = view.safeAreaLayoutGuide
    let fillSafeArea = panelArea.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor)
    fillSafeArea.priority = .defaultHigh
    NSLayoutConstraint.activate([
      panelArea.topAnchor.constraint(equalTo: safeArea.topAnchor),
      panelArea.leftAnchor.constraint(equalTo: safeArea.leftAnchor),
      panelArea.rightAnchor.constraint(equalTo: safeArea.rightAnchor),
      panelArea.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor),
      fillSafeArea,
    ])
    render(0)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    let region = view.bounds.inset(by: placementInsets?.edges ?? .zero)
    let area = panelArea.layoutFrame.intersection(region)
    content.bounds.size = area.isNull ? .zero : CGSize(
      width: min(panelSize.width, area.width), height: min(panelSize.height, area.height)
    )
    content.clipsToBounds = placementInsets != nil || content.bounds.size != panelSize
    if !area.isNull {
      content.center = CGPoint(x: area.midX, y: area.midY)
    }
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    if !isLeaving { animateIn() }
  }

  func animateIn() {
    isLeaving = false
    exitCompletion = nil
    guard animates else { return spring.set(1) }
    spring.animate(to: 1, duration: motion.enterDuration, dampingRatio: motion.enterDampingRatio)
  }

  func animateOut(_ completion: @escaping () -> Void) {
    isLeaving = true
    exitCompletion = completion
    guard animates, viewIfLoaded?.window != nil else { return finishExit() }
    spring.animate(to: 0, duration: motion.exitDuration, dampingRatio: motion.exitDampingRatio) { [weak self] in
      self?.completeExit()
    }
  }

  func finishExit() {
    spring.set(0)
    completeExit()
  }

  private func completeExit() {
    let completion = exitCompletion
    exitCompletion = nil
    completion?()
  }

  /// Reduce Motion turned on mid-animation: finish at the target without moving.
  func settleIfReduced() {
    guard motion.reduced, spring.isRunning else { return }
    render(spring.value)
  }

  private func render(_ progress: CGFloat) {
    scrim.progress = progress
    let shown = min(max(progress, 0), 1)
    content.alpha = shown
    if motion.reduced {
      content.transform = .identity
    } else {
      let scale = CGFloat(motion.scale) + (1 - CGFloat(motion.scale)) * progress
      content.transform = CGAffineTransform(translationX: 0, y: CGFloat(motion.offset) * (1 - progress))
        .scaledBy(x: scale, y: scale)
    }
  }
}

final class HybridNativeDialog: HybridNativeDialogSpec {
  typealias AllowedChildrenType = any View

  private let anchor = DialogAnchor()
  var view: UIView { anchor }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let content = UIView()
  private var presentation: NativePresentation?
  private var renderedChoices: [DialogChoice] = []
  private var renderedCancelLabel = ""
  private weak var previousFocus: AnyObject?
  private weak var previousTrigger: UIView?
  private var scheduled = false
  private var defaultPopoverMargins: UIEdgeInsets?

  var open = false
  var custom = false
  var presentationMode: DialogPresentation = .dialog
  var arrow: PopoverArrow = .any
  var glass = false
  var overlayColor: Double?
  var backdropColor: Double?
  var scrim: ScrimStyle = .dim
  var scrimColor: Double?
  var scrimMaterial: ScrimMaterial = .thin
  var scrimIntensity: Double = 1
  var dismissOnScrimPress = false
  var motion: PresentationMotion?
  var title = ""
  var message: String?
  var cancelLabel = ""
  var choices: [DialogChoice] = []
  var dark = false
  var animatePresentation = true
  var returnFocus: (any HybridViewSpec)?
  var placementInsets: DialogPlacementInsets?
  var onChoice: (any Callback<String, Void>)?
  var onCancel: (any Callback<DismissReason, Void>)?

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

  deinit {
    // Released without leaving the window first: never leave the controller presented.
    presentation?.dismiss(animated: false) {}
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
    if let dialog = presentation?.controller as? DialogContentController {
      dialog.panelSize = anchor.bounds.size
      dialog.viewIfLoaded?.setNeedsLayout()
    } else if presentation == nil {
      content.bounds.size = anchor.bounds.size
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
      // Reopened while the custom dialog fades out: reverse from where it is.
      if session.ending, !session.resume() { return }
      session.controller.overrideUserInterfaceStyle = dark ? .dark : .light
      if let dialog = session.controller as? DialogContentController {
        configure(dialog)
      } else if let alert = session.controller as? UIAlertController {
        updateAlert(alert)
      } else if let popover = session.controller.popoverPresentationController, let trigger = returnFocus?.view {
        updatePopover(popover, trigger: trigger)
      }
      return
    }
    guard !custom || content.bounds.width > 0,
          let presenter = anchor.availablePresenter else { return }
    let trigger = returnFocus?.view
    if presentationMode != .dialog, trigger?.window == nil { return }
    if previousTrigger == nil { previousTrigger = trigger }
    if previousFocus == nil {
      previousFocus = UIAccessibility.focusedElement(using: .notificationVoiceOver) as AnyObject?
    }

    let controller: UIViewController
    switch presentationMode {
    case .popover:
      let hosted = PopoverPresentation(content: content)
      hosted.onCancel = { [weak self] in try? self?.onCancel?.callSync(.escape) }
      controller = hosted
    case .dialog where custom:
      let hosted = DialogContentController(content: content)
      hosted.onCancel = { [weak self] in try? self?.onCancel?.callSync(.escape) }
      hosted.onScrimPress = { [weak self] in
        guard let self, self.dismissOnScrimPress, self.presentation?.ending == false else { return }
        try? self.onCancel?.callSync(.overlay)
      }
      configure(hosted)
      controller = hosted
    default:
      controller = makeAlert()
    }

    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    let session = NativePresentation(controller)
    session.staysPopover = presentationMode == .popover
    presentation = session
    session.onInteractiveDismiss = { [weak self] in
      try? self?.onCancel?.callSync(.overlay)
      self?.didDismiss()
    }

    if let popover = controller.popoverPresentationController, let trigger {
      updatePopover(popover, trigger: trigger)
      popover.delegate = session
    } else if presentationMode == .actionSheet {
      controller.presentationController?.delegate = session
    }

    // The custom dialog animates itself; UIKit's cover-vertical would slide the overlay too.
    let systemAnimation = animatePresentation && !(controller is OwnedTransition)
    presenter.present(controller, animated: systemAnimation) { [weak self] in
      if self?.presentation?.ending == false, controller is CancellablePresentation {
        UIAccessibility.post(notification: .screenChanged, argument: nil)
      }
    }
  }

  private func configure(_ dialog: DialogContentController) {
    let fallback = backdropColor.map { UIColor(rgba: UInt32($0)) } ?? UIColor.black.withAlphaComponent(0.4)
    let color = scrimColor.map { UIColor(rgba: UInt32($0)) } ?? fallback
    dialog.scrim.configure(style: scrim, color: color, material: scrimMaterial, intensity: CGFloat(scrimIntensity))
    dialog.placementInsets = placementInsets
    dialog.panelSize = anchor.bounds.size
    dialog.viewIfLoaded?.setNeedsLayout()
    dialog.motion = motion ?? DialogContentController.defaultMotion
    dialog.animates = animatePresentation
    dialog.settleIfReduced()
  }

  private func updatePopover(_ popover: UIPopoverPresentationController, trigger: UIView) {
    popover.sourceView = trigger
    popover.sourceRect = trigger.bounds
    if presentationMode == .popover {
      placePopover(popover, trigger: trigger)
      popover.backgroundColor = glass ? nil
        : overlayColor.map { UIColor(rgba: UInt32($0)) } ?? .secondarySystemBackground
    }
  }

  private func placePopover(_ popover: UIPopoverPresentationController, trigger: UIView) {
    let defaults = defaultPopoverMargins ?? popover.popoverLayoutMargins
    defaultPopoverMargins = defaults
    let controller = popover.presentedViewController
    guard let placementInsets, let window = trigger.window else {
      popover.popoverLayoutMargins = defaults
      popover.permittedArrowDirections = arrowDirection
      controller.preferredContentSize = anchor.bounds.size
      return
    }

    let fold = placementInsets.edges
    let safeArea = window.safeAreaInsets
    let margins = UIEdgeInsets(
      top: max(fold.top, safeArea.top, defaults.top),
      left: max(fold.left, safeArea.left, defaults.left),
      bottom: max(fold.bottom, safeArea.bottom, defaults.bottom),
      right: max(fold.right, safeArea.right, defaults.right)
    )
    popover.popoverLayoutMargins = margins
    let region = window.bounds.inset(by: margins)
    // Keep room for UIKit's arrow and chrome on either axis.
    let chrome: CGFloat = 24
    let size = CGSize(
      width: min(anchor.bounds.width, max(1, region.width - chrome)),
      height: min(anchor.bounds.height, max(1, region.height - chrome))
    )
    controller.preferredContentSize = size
    let source = trigger.convert(trigger.bounds, to: window)
    let availableSource = source.intersection(region)
    let projectedSource = availableSource.isNull || availableSource.isEmpty
      ? CGRect(
        x: min(max(source.midX, region.minX), region.maxX - 1),
        y: min(max(source.midY, region.minY), region.maxY - 1), width: 1, height: 1
      )
      : availableSource
    popover.sourceRect = trigger.convert(projectedSource, from: window)
    popover.permittedArrowDirections = switch arrow {
    case .up where region.maxY - projectedSource.maxY < size.height + chrome: [.up, .down]
    case .down where projectedSource.minY - region.minY < size.height + chrome: [.up, .down]
    case .left where region.maxX - projectedSource.maxX < size.width + chrome: [.left, .right]
    case .right where projectedSource.minX - region.minX < size.width + chrome: [.left, .right]
    default: arrowDirection
    }
  }

  private func updateAlert(_ alert: UIAlertController) {
    let sameChoices = choices.elementsEqual(renderedChoices) { choice, rendered in
      choice.id == rendered.id && choice.label == rendered.label
        && choice.destructive == rendered.destructive && choice.cancel == rendered.cancel
    }
    guard sameChoices, renderedCancelLabel == cancelLabel else {
      close(animated: false)
      return
    }
    alert.title = title
    alert.message = message
    for (action, choice) in zip(alert.actions, choices) {
      action.isEnabled = !choice.disabled
    }
  }

  private var arrowDirection: UIPopoverArrowDirection {
    switch arrow {
    case .any: .any
    case .up: .up
    case .down: .down
    case .left: .left
    case .right: .right
    }
  }

  private func makeAlert() -> UIAlertController {
    renderedChoices = choices
    renderedCancelLabel = cancelLabel
    let isActionSheet = presentationMode == .actionSheet
    let alert = UIAlertController(title: title, message: message, preferredStyle: isActionSheet ? .actionSheet : .alert)
    for choice in choices {
      let style: UIAlertAction.Style = choice.cancel == true ? .cancel : choice.destructive ? .destructive : .default
      let item = UIAlertAction(title: choice.label, style: style) { [weak self] _ in
        self?.finishSystemAction { try self?.onChoice?.callSync(choice.id) }
      }
      item.isEnabled = !choice.disabled
      alert.addAction(item)
    }
    if !isActionSheet {
      alert.addAction(UIAlertAction(title: cancelLabel, style: .cancel) { [weak self] _ in
        self?.finishSystemAction { try self?.onCancel?.callSync(.cancel) }
      })
    }
    return alert
  }

  private func finishSystemAction(_ action: () throws -> Void) {
    presentation?.performSystemAction({ try? action() }) { [weak self] in
      self?.didDismiss()
    }
  }

  private func close(animated: Bool) {
    presentation?.dismiss(animated: animated) { [weak self] in self?.didDismiss() }
  }

  private func didDismiss() {
    if presentation?.controller is CancellablePresentation {
      content.transform = .identity
      content.alpha = 1
      content.clipsToBounds = false
      content.bounds.size = anchor.bounds.size
      anchor.addSubview(content)
    }
    presentation = nil
    defaultPopoverMargins = nil
    if !open || anchor.window == nil {
      let target = presentationMode == .dialog
        ? previousFocus ?? previousTrigger
        : previousTrigger ?? previousFocus
      if anchor.window != nil, let target {
        UIAccessibility.post(notification: .screenChanged, argument: target)
      }
      previousFocus = nil
      previousTrigger = nil
    }
    scheduleUpdate()
  }
}

private extension DialogPlacementInsets {
  var edges: UIEdgeInsets {
    UIEdgeInsets(top: top, left: left, bottom: bottom, right: right)
  }
}
