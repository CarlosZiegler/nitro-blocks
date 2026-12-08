internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class ColorWellHostView: UIView {
  let control = UIColorWell()

  override init(frame: CGRect) {
    super.init(frame: frame)
    addSubview(control)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func sizeThatFits(_ size: CGSize) -> CGSize {
    selectionTapSize(control.intrinsicContentSize, minimumWidth: 48)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    control.sizeToFit()
    control.center = CGPoint(x: bounds.midX, y: bounds.midY)
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard let hit = super.hitTest(point, with: event) else { return nil }
    return hit === self && control.isEnabled ? control : hit
  }
}

final class HybridNativeColorWell: HybridNativeColorWellSpec {
  typealias AllowedChildrenType = Never

  let view = ColorWellHostView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" {
    didSet {
      view.control.accessibilityLabel = label
      if title == nil { view.control.title = label }
    }
  }
  var title: String? {
    didSet {
      view.control.title = title ?? label
    }
  }
  var hint: String? { didSet { view.control.accessibilityHint = hint } }
  var disabled = false {
    didSet {
      view.control.isEnabled = !disabled
      view.isUserInteractionEnabled = !disabled
    }
  }
  var supportsAlpha = false {
    didSet { view.control.supportsAlpha = supportsAlpha }
  }
  var onChange: (any Callback<String, Void>)?

  private var writing = false
  private var lastHex: String?

  override init() throws {
    try super.init()
    registerSelectionMeasure(layoutNode, view: view)
    view.control.supportsAlpha = false
    view.control.addAction(UIAction { [weak self] _ in
      guard let self, !self.writing, !self.disabled else { return }
      guard let selected = self.view.control.selectedColor else { return }
      let hex = Self.formatHex(selected, supportsAlpha: self.supportsAlpha, traits: self.view.traitCollection)
      guard hex != self.lastHex else { return }
      self.lastHex = hex
      do {
        try self.onChange?.callSync(hex)
      } catch {
        UIErrorHandler.report(error)
      }
    }, for: .valueChanged)
  }

  func setValue(hex: String) {
    lastHex = hex
    guard let color = Self.parseHex(hex) else { return }
    writing = true
    view.control.selectedColor = color
    writing = false
  }

  private static func parseHex(_ hex: String) -> UIColor? {
    let raw = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard raw.count == 6 || raw.count == 8, let value = UInt64(raw, radix: 16) else { return nil }
    if raw.count == 6 {
      let r = CGFloat((value >> 16) & 0xff) / 255
      let g = CGFloat((value >> 8) & 0xff) / 255
      let b = CGFloat(value & 0xff) / 255
      return UIColor(red: r, green: g, blue: b, alpha: 1)
    }
    let r = CGFloat((value >> 24) & 0xff) / 255
    let g = CGFloat((value >> 16) & 0xff) / 255
    let b = CGFloat((value >> 8) & 0xff) / 255
    let a = CGFloat(value & 0xff) / 255
    return UIColor(red: r, green: g, blue: b, alpha: a)
  }

  private static func formatHex(_ color: UIColor, supportsAlpha: Bool, traits: UITraitCollection) -> String {
    let resolved = color.resolvedColor(with: traits)
    var r: CGFloat = 0
    var g: CGFloat = 0
    var b: CGFloat = 0
    var a: CGFloat = 1
    if let srgb = CGColorSpace(name: CGColorSpace.sRGB),
       let converted = resolved.cgColor.converted(to: srgb, intent: .defaultIntent, options: nil),
       let components = converted.components,
       components.count >= 3 {
      r = components[0]
      g = components[1]
      b = components[2]
      a = converted.alpha
    } else {
      resolved.getRed(&r, green: &g, blue: &b, alpha: &a)
    }
    let red = Int(round(min(max(r, 0), 1) * 255))
    let green = Int(round(min(max(g, 0), 1) * 255))
    let blue = Int(round(min(max(b, 0), 1) * 255))
    let alpha = Int(round(min(max(a, 0), 1) * 255))
    if supportsAlpha && alpha < 255 {
      return String(format: "#%02X%02X%02X%02X", red, green, blue, alpha)
    }
    return String(format: "#%02X%02X%02X", red, green, blue)
  }
}
