internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class MenuButton: PresentationTrigger {
  var opened: (() -> Void)?
  var closed: (() -> Void)?
  private var session = 0

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
    session += 1
    opened?()
  }

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
    let session = self.session
    let finish = { [weak self] in
      guard let self, self.session == session else { return }
      self.closed?()
    }
    if let animator {
      animator.addCompletion(finish)
    } else {
      // UIKit can deliver the item action after willEnd when there is no animation.
      DispatchQueue.main.async(execute: finish)
    }
  }
}

final class HybridNativeMenu: HybridNativeMenuSpec {
  typealias AllowedChildrenType = Never

  private let button = MenuButton()
  var view: UIView { button }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = ""
  var name = ""
  var cancelLabel = ""
  var contextTrigger = false
  var disabled = false
  var dark = false
  var textColor: Double?
  var fontSize: Double = 17
  var fontAsset: String?
  var fontWeight: String?
  var onIntrinsicSizeChange: (any Callback<(), Void>)?
  var nodes: [MenuNode] = []
  var animatePresentation = true
  var onShow: (any Callback<(), Void>)?
  var onDismiss: (any Callback<(), Void>)?
  var onPressItem: (any Callback<String, Void>)?
  private var actionSheet: NativePresentation?
  private var renderedNodes: [MenuNode] = []
  private var renderedName: String?

  override init() throws {
    try super.init()
    button.measure(on: layoutNode)
    button.sizeChanged = { [weak self] in
      if let self { NLMarkDirty(self.layoutNode.ref) }
    }
    button.contentSizeChanged = { [weak self] in try? self?.onIntrinsicSizeChange?.callSync() }
    button.opened = { [weak self] in try? self?.onShow?.callSync() }
    button.closed = { [weak self] in
      guard let self else { return }
      try? self.onDismiss?.callSync()
      if self.button.window != nil {
        UIAccessibility.post(notification: .layoutChanged, argument: self.button)
      }
    }
    button.changedWindow = { [weak self] in
      if self?.button.window == nil { self?.close(animated: false) }
    }
  }

  func afterUpdate() {
    if disabled { close(animated: animatePresentation) }
    button.update(
      title: label, icon: contextTrigger ? nil : "ellipsis.circle",
      textColor: textColor, fontSize: fontSize, fontAsset: fontAsset, fontWeight: fontWeight, dark: dark
    )
    button.accessibilityLabel = label
    button.isEnabled = !disabled
    button.showsMenuAsPrimaryAction = !contextTrigger
    let unchanged = renderedName == name && nodes.elementsEqual(renderedNodes) { left, right in
      left.parent == right.parent && left.kind == right.kind && left.label == right.label
        && left.id == right.id && left.icon == right.icon && left.disabled == right.disabled
        && left.destructive == right.destructive && left.selected == right.selected
    }
    if !unchanged {
      renderedNodes = nodes
      renderedName = name
      button.menu = nodes.isEmpty ? nil : makeMenu()
    }
  }

  private func makeMenu() -> UIMenu {
    let byParent = Dictionary(grouping: nodes.enumerated(), by: { Int($0.element.parent) })
    func elements(parent: Int) -> [UIMenuElement] {
      (byParent[parent] ?? []).map { index, node in
        let image = node.icon.flatMap { UIImage(systemName: $0) }
        if node.kind != "item" {
          return UIMenu(
            title: node.label, image: image,
            options: node.kind == "group" ? .displayInline : [],
            children: elements(parent: index)
          )
        }
        var attributes: UIMenuElement.Attributes = []
        if node.disabled { attributes.insert(.disabled) }
        if node.destructive { attributes.insert(.destructive) }
        return UIAction(title: node.label, image: image, attributes: attributes, state: node.selected ? .on : .off) { [weak self] _ in
          try? self?.onPressItem?.callSync(node.id)
        }
      }
    }
    return UIMenu(title: name, children: elements(parent: -1))
  }

  func showMenu() throws -> Bool {
    guard !disabled, nodes.contains(where: { $0.kind == "item" }) else { return false }
    if let actionSheet { return !actionSheet.ending }
    guard let presenter = button.availablePresenter else { return false }
    // A native action list also works when the caller cannot synthesize a context gesture.
    let alert = UIAlertController(title: name, message: nil, preferredStyle: .actionSheet)
    alert.overrideUserInterfaceStyle = dark ? .dark : .light
    for option in nodes.filter({ $0.kind == "item" }) {
      let action = UIAlertAction(title: option.selected ? "✓ " + option.label : option.label, style: option.destructive ? .destructive : .default) { [weak self] _ in
        self?.performSystemAction {
          try? self?.onPressItem?.callSync(option.id)
        }
      }
      action.isEnabled = !option.disabled
      alert.addAction(action)
    }
    alert.addAction(UIAlertAction(title: cancelLabel, style: .cancel) { [weak self] _ in self?.performSystemAction({}) })
    alert.popoverPresentationController?.sourceView = button
    alert.popoverPresentationController?.sourceRect = button.bounds
    let session = NativePresentation(alert)
    session.onInteractiveDismiss = { [weak self] in self?.finishActionSheet() }
    alert.presentationController?.delegate = session
    actionSheet = session
    presenter.present(alert, animated: animatePresentation)
    return true
  }

  func hideMenu() throws {
    close(animated: animatePresentation)
  }

  private func close(animated: Bool) {
    button.contextMenuInteraction?.dismissMenu()
    actionSheet?.dismiss(animated: animated) { [weak self] in self?.finishActionSheet() }
  }

  private func performSystemAction(_ action: () -> Void) {
    actionSheet?.performSystemAction(action) { [weak self] in self?.finishActionSheet() }
  }

  private func finishActionSheet() {
    actionSheet = nil
    try? onDismiss?.callSync()
    button.restorePresentationFocus()
  }
}
