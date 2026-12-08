internal import UIKit

/// A presented controller that animates its own entrance and exit. UIKit presents and dismisses
/// it without animation, around `animateIn` and `animateOut`.
protocol OwnedTransition: AnyObject {
  var isLeaving: Bool { get }
  func animateIn()
  func animateOut(_ completion: @escaping () -> Void)
  /// End a running exit now and run its completion, e.g. when the host unmounts mid-exit.
  func finishExit()
}

/// Retain the presented controller through a transition, even if its Nitro host is detached.
final class NativePresentation: NSObject, UIPopoverPresentationControllerDelegate {
  let controller: UIViewController
  private(set) var ending = false
  var onInteractiveDismiss: (() -> Void)?
  var staysPopover = false

  func adaptivePresentationStyle(for controller: UIPresentationController) -> UIModalPresentationStyle {
    staysPopover ? .none : .automatic
  }

  func adaptivePresentationStyle(for controller: UIPresentationController, traitCollection: UITraitCollection) -> UIModalPresentationStyle {
    adaptivePresentationStyle(for: controller)
  }

  init(_ controller: UIViewController) {
    self.controller = controller
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    guard !ending else { return }
    ending = true
    onInteractiveDismiss?()
  }

  func popoverPresentationControllerDidDismissPopover(_ popoverPresentationController: UIPopoverPresentationController) {
    presentationControllerDidDismiss(popoverPresentationController)
  }

  func dismiss(animated: Bool, completion: @escaping () -> Void) {
    if ending {
      // An unmount or route change during an owned exit must not wait for the spring: the host
      // may be gone by then, and the transparent controller would keep blocking the screen.
      if !animated, let owned = controller as? OwnedTransition, owned.isLeaving { owned.finishExit() }
      return
    }
    ending = true
    let owned = controller as? OwnedTransition
    let finishPresentation = { [controller] in
      guard let presenter = controller.presentingViewController,
            presenter.presentedViewController === controller else {
        completion()
        return
      }
      presenter.dismiss(animated: animated && owned == nil, completion: completion)
    }
    if let owned, animated {
      // Fade out on the controller's own spring, then remove it. `resume` can still reverse this.
      // The session holds itself until the exit ends so the controller is always removed, even
      // when its Nitro host is released first.
      owned.animateOut { [self] in
        guard ending else { return }
        finishPresentation()
      }
      return
    }
    if controller.isBeingPresented, let transition = controller.transitionCoordinator,
       transition.animate(alongsideTransition: nil, completion: { _ in finishPresentation() }) {
      return
    }
    finishPresentation()
  }

  /// Reverse an exit the controller is still animating. False once UIKit has started removing it.
  func resume() -> Bool {
    guard ending, let owned = controller as? OwnedTransition, owned.isLeaving,
          !controller.isBeingDismissed, controller.presentingViewController != nil else { return false }
    ending = false
    owned.animateIn()
    return true
  }

  func performSystemAction(_ action: () -> Void, completion: @escaping () -> Void) {
    guard !ending else { return }
    ending = true
    action()
    // UIAlertController starts its own dismissal after returning from the action handler.
    DispatchQueue.main.async { [self] in
      awaitSystemDismissal(completion)
    }
  }

  private func awaitSystemDismissal(_ completion: @escaping () -> Void) {
    if let transition = controller.transitionCoordinator,
       transition.animate(alongsideTransition: nil, completion: { _ in completion() }) {
      return
    }
    if controller.presentingViewController?.presentedViewController === controller {
      DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(16)) { [self] in
        awaitSystemDismissal(completion)
      }
    } else {
      completion()
    }
  }
}

final class PresentationBackdrop: UIView {
  var escape: (() -> Void)?

  override var canBecomeFirstResponder: Bool { true }

  override var keyCommands: [UIKeyCommand]? { [escapeCommand] }

  private lazy var escapeCommand: UIKeyCommand = {
    let command = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(handleEscape))
    command.wantsPriorityOverSystemBehavior = true
    return command
  }()

  @objc private func handleEscape() { escape?() }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let remaining = presses.filter { $0.key?.keyCode != .keyboardEscape }
    if remaining.count < presses.count { escape?() }
    if !remaining.isEmpty { super.pressesBegan(remaining, with: event) }
  }
}

class CancellablePresentation: UIViewController {
  let backdrop = PresentationBackdrop()
  var onCancel: (() -> Void)?

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    backdrop.escape = { [weak self] in self?.onCancel?() }
    backdrop.becomeFirstResponder()
  }

  override func accessibilityPerformEscape() -> Bool {
    onCancel?()
    return true
  }
}

extension UIView {
  var availablePresenter: UIViewController? {
    guard var presenter = window?.rootViewController else { return nil }
    while let next = presenter.presentedViewController {
      guard !next.isBeingDismissed else { return nil }
      presenter = next
    }
    return presenter is UIAlertController ? nil : presenter
  }

  func restorePresentationFocus() {
    guard window != nil else { return }
    UIAccessibility.post(notification: .screenChanged, argument: self)
  }
}
