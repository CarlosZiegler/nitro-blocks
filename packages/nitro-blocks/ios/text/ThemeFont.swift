internal import CoreText
internal import UIKit
internal import os

/// Bundled assets use the same data catalog as NitroUI's renderer.
enum ThemeFont {
  // The renderer bridge is optional for apps on the unpatched SDK.
  private static let renderer = NSClassFromString("NitroUIAssetFonts") as? NSObject.Type
  private static let lookup = NSSelectorFromString("fontNamed:")
  #if DEBUG
  private static let logger = Logger(subsystem: "dev.nitro.ui.kit", category: "ThemeFont")
  private static var reportedMissing: Set<String> = []
  #endif
  private static var bundled: [String: CTFontDescriptor] = [:]

  static func scaled(
    size: CGFloat,
    asset: String?,
    weight: String?,
    traits: UITraitCollection
  ) -> UIFont {
    let custom = asset.flatMap { load(name: $0, size: size) }
    let base: UIFont
    if let custom {
      base = custom
    } else {
      let systemWeight: UIFont.Weight
      switch weight {
      case "medium": systemWeight = .medium
      case "semibold": systemWeight = .semibold
      case "bold": systemWeight = .bold
      default: systemWeight = .regular
      }
      base = .systemFont(ofSize: size, weight: systemWeight)
    }
    return UIFontMetrics(forTextStyle: .body).scaledFont(for: base, compatibleWith: traits)
  }

  private static func load(name: String, size: CGFloat) -> UIFont? {
    if let font = renderer?.perform(lookup, with: name)?.takeUnretainedValue() as? UIFont {
      return font.withSize(size)
    }
    if let descriptor = bundled[name] {
      return CTFontCreateWithFontDescriptor(descriptor, size, nil) as UIFont
    }
    if let data = NSDataAsset(name: name)?.data,
       let descriptor = CTFontManagerCreateFontDescriptorFromData(data as CFData) {
      bundled[name] = descriptor
      return CTFontCreateWithFontDescriptor(descriptor, size, nil) as UIFont
    }
    #if DEBUG
    if reportedMissing.insert(name).inserted {
      logger.warning("Font asset \(name, privacy: .public) could not be loaded. Import the font and rebuild the app.")
    }
    #endif
    return nil
  }
}
