internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Reads Dynamic Type for the theme. JavaScript scales `Text` font size and line height with it;
/// native hosts that already use `UIFontMetrics` receive the unscaled size back.
final class HybridTextScale: HybridTextScaleSpec {
  private static let styles: [String: UIFont.TextStyle] = [
    "largeTitle": .largeTitle, "title1": .title1, "title2": .title2, "title3": .title3,
    "headline": .headline, "body": .body, "callout": .callout, "subheadline": .subheadline,
    "footnote": .footnote, "caption1": .caption1, "caption2": .caption2,
  ]

  func factor(textStyle: String) throws -> Double {
    let style = Self.styles[textStyle] ?? .body
    let traits = Self.appTraits()
    let base: CGFloat = 100
    return Double(UIFontMetrics(forTextStyle: style).scaledValue(for: base, compatibleWith: traits) / base)
  }

  func observe(onChange: any Callback<(), Void>) throws -> any Callback<(), Void> {
    let observer = NotificationCenter.default.addObserver(
      forName: UIContentSizeCategory.didChangeNotification,
      object: nil,
      queue: .main
    ) { _ in
      do {
        try onChange.callSync()
      } catch {
        UIErrorHandler.report(error)
      }
    }
    let observation = TextScaleObservation(observer)
    return .native { observation.cancel() }
  }

  /// The foreground scene's traits: the app's own content size category, not a view's override.
  private static func appTraits() -> UITraitCollection {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    return scene?.traitCollection ?? UITraitCollection.current
  }
}

private final class TextScaleObservation: @unchecked Sendable {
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
