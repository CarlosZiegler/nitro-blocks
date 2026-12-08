internal import NitroModules
internal import UIKit

/// Test support for mounted pressables. The release build has no synthetic input path.
final class HybridPressTrackerProbe: HybridPressTrackerProbeSpec {
  func step(target: any HybridNativePressableSpec, phase: String, x: Double, y: Double) throws -> Bool {
    #if DEBUG
    return (target as? HybridNativePressable)?.probeTouch(phase, at: CGPoint(x: x, y: y)) ?? false
    #else
    return false
    #endif
  }

  func tapSemantics(label: String) throws -> String {
    #if DEBUG
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    guard let control = windows.lazy.compactMap({ Self.find(label, in: $0) }).first else { return "missing" }
    // Land on the title, not the padding: the text is what a finger aims at.
    let text = Self.firstLabel(in: control)
    let point = text.map { control.convert(CGPoint(x: $0.bounds.midX, y: $0.bounds.midY), from: $0) }
      ?? CGPoint(x: control.bounds.midX, y: control.bounds.midY)
    return control.probeTap(at: point)
    #else
    return "unavailable"
    #endif
  }

  func pressLookSemantics(label: String, phase: String) throws -> String {
    #if DEBUG
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    guard let control = windows.lazy.compactMap({ Self.find(label, in: $0) }).first else { return "missing" }
    return control.probePressLook(phase: phase)
    #else
    return "unavailable"
    #endif
  }

  #if DEBUG
  private static func find(_ label: String, in view: UIView) -> SemanticsControl? {
    if let control = view as? SemanticsControl, control.isAccessibilityElement, control.accessibilityLabel == label {
      return control
    }
    for child in view.subviews {
      if let found = find(label, in: child) { return found }
    }
    return nil
  }

  private static func firstLabel(in view: UIView) -> UILabel? {
    for child in view.subviews {
      if let label = child as? UILabel, !label.isHidden, label.bounds.width > 0 { return label }
      if let found = firstLabel(in: child) { return found }
    }
    return nil
  }
  #endif
}
