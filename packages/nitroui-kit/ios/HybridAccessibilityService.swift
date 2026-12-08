internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridAccessibilityService: HybridAccessibilityServiceSpec {
  private weak var alert: UIAlertController?
  private var approvalWindow: UIWindow?
  private weak var previousKeyWindow: UIWindow?

  func cancelConfirmation() throws {
    alert?.dismiss(animated: false)
    alert = nil
    restoreKeyWindow()
  }

  func announce(message: String) throws {
    UIAccessibility.post(notification: .announcement, argument: message)
  }

  func isReduceTransparencyEnabled() throws -> Bool {
    UIAccessibility.isReduceTransparencyEnabled
  }

  func observeReduceTransparency(onChange: any Callback<(), Void>) throws -> any Callback<(), Void> {
    observe(UIAccessibility.reduceTransparencyStatusDidChangeNotification, onChange)
  }

  func isReduceMotionEnabled() throws -> Bool {
    UIAccessibility.isReduceMotionEnabled
  }

  func observeReduceMotion(onChange: any Callback<(), Void>) throws -> any Callback<(), Void> {
    observe(UIAccessibility.reduceMotionStatusDidChangeNotification, onChange)
  }

  private func observe(
    _ name: Notification.Name, _ onChange: any Callback<(), Void>
  ) -> any Callback<(), Void> {
    let observer = NotificationCenter.default.addObserver(
      forName: name,
      object: nil,
      queue: .main
    ) { _ in
      do {
        try onChange.callSync()
      } catch {
        UIErrorHandler.report(error)
      }
    }
    let observation = NotificationObservation(observer)
    return .native { observation.cancel() }
  }

  func confirm(
    message: String,
    approveLabel: String,
    cancelLabel: String,
    onResult: any Callback<Bool, Void>
  ) throws {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = scenes.first {
      $0.activationState == .foregroundActive && $0.keyWindow != nil
    }?.keyWindow
    guard var presenter = window?.rootViewController else {
      try onResult.callSync(false)
      return
    }
    while let presented = presenter.presentedViewController {
      presenter = presented
    }
    guard alert == nil, presenter.viewIfLoaded?.window != nil else {
      try onResult.callSync(false)
      return
    }

    if presenter is UIAlertController, let window, let scene = window.windowScene {
      let overlay = UIWindow(windowScene: scene)
      overlay.windowLevel = .alert + 1
      overlay.overrideUserInterfaceStyle = presenter.traitCollection.userInterfaceStyle
      let host = UIViewController()
      host.view.backgroundColor = .clear
      overlay.rootViewController = host
      previousKeyWindow = window
      approvalWindow = overlay
      overlay.makeKeyAndVisible()
      presenter = host
    }

    let alert = UIAlertController(title: message, message: nil, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: cancelLabel, style: .cancel) { [weak self] _ in
      self?.finish(onResult, approved: false)
    })
    alert.addAction(UIAlertAction(title: approveLabel, style: .default) { [weak self] _ in
      self?.finish(onResult, approved: true)
    })
    self.alert = alert
    presenter.present(alert, animated: true)
  }

  private func restoreKeyWindow() {
    guard let approvalWindow else { return }
    approvalWindow.isHidden = true
    self.approvalWindow = nil
    previousKeyWindow?.makeKey()
    previousKeyWindow = nil
  }

  private func finish(_ onResult: any Callback<Bool, Void>, approved: Bool) {
    alert = nil
    restoreKeyWindow()
    do {
      try onResult.callSync(approved)
    } catch {
      UIErrorHandler.report(error)
    }
  }
}

// The token is immutable and NotificationCenter permits removal from any thread.
private final class NotificationObservation: @unchecked Sendable {
  private let token: any NSObjectProtocol

  init(_ token: any NSObjectProtocol) {
    self.token = token
  }

  func cancel() {
    NotificationCenter.default.removeObserver(token)
  }

  deinit {
    cancel()
  }
}
