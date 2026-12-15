internal import NitroModules
internal import UIKit

final class HybridLayoutMetrics: HybridLayoutMetricsSpec {
  /// One device pixel in points, taken from the active window scene's screen.
  var hairline: Double {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }
      ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    let scale = scene?.screen.scale ?? UITraitCollection.current.displayScale
    return scale > 0 ? 1 / Double(scale) : 1
  }
}
