internal import LocalAuthentication
internal import NitroModules
import UIKit

final class HybridExampleSupport: HybridExampleSupportSpec {
  private var walletAuthentication: LAContext?

  func requestWalletBiometrics(reason: String, cancelLabel: String, onResult: any Callback<Bool, Void>) {
    cancelWalletBiometrics()
    let context = LAContext()
    context.localizedCancelTitle = cancelLabel
    guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else {
      _ = try? onResult.callSync(false)
      return
    }
    walletAuthentication = context
    context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) { [weak self, weak context] matched, _ in
      DispatchQueue.main.async {
        guard let self, let context, self.walletAuthentication === context else { return }
        self.walletAuthentication = nil
        _ = try? onResult.callSync(matched)
      }
    }
  }

  func cancelWalletBiometrics() {
    walletAuthentication?.invalidate()
    walletAuthentication = nil
  }

  func activateAccessibilityElement(label: String) -> Bool {
    guard let root = Self.frontView, let window = root.window else { return false }
    let matches: (UIView) -> Bool = { $0.isAccessibilityElement && $0.accessibilityLabel == label }
    // Include floating panels installed directly in the window above the front controller.
    let overlays = window.subviews.reversed().prefix { $0 !== root && !root.isDescendant(of: $0) }
    let element = overlays.lazy.compactMap { Self.find(in: $0, where: matches) }.first
      ?? Self.find(in: root, where: matches)
    return element?.accessibilityActivate() ?? false
  }

  func crashNatively(kind: String) throws {
    // A real native crash for the crash lab: Swift traps with EXC_BREAKPOINT, reported by MetricKit.
    let values: [Int] = []
    _ = values[kind.count]
  }

  func launchArgument(name: String) throws -> String? {
    UserDefaults.standard.string(forKey: name)
  }

  func typeCharacter(character: String) throws -> Bool {
    guard Thread.isMainThread, UserDefaults.standard.string(forKey: "exampleTour") != nil,
      character.count == 1, let root = Self.frontView,
      let editor = Self.find(in: root, where: { $0.isFirstResponder }) as? UIKeyInput
    else { return false }
    editor.insertText(character)
    return true
  }

  func expandSheet() throws -> Bool {
    guard Thread.isMainThread, UserDefaults.standard.string(forKey: "exampleTour") != nil,
      var controller = Self.keyWindow?.rootViewController else { return false }
    while let next = controller.presentedViewController { controller = next }
    guard let sheet = controller.sheetPresentationController, let largest = sheet.detents.last else { return false }
    sheet.animateChanges { sheet.selectedDetentIdentifier = largest.identifier }
    return true
  }

  func recordTourStatus(status: String) throws {
    guard UserDefaults.standard.string(forKey: "exampleTour") != nil else { return }
    let file = URL.documentsDirectory.appendingPathComponent("example-tour-status.txt")
    try status.write(to: file, atomically: true, encoding: .utf8)
  }

  func scrollBy(points: Double, seconds: Double) throws {
    DispatchQueue.main.async {
      guard let scrollView = Self.frontScrollView() else { return }
      let start = scrollView.contentOffset.y
      ScrollAnimation.run(on: scrollView, from: start, to: start + points, seconds: seconds)
    }
  }

  func scrollToTop(seconds: Double) throws {
    DispatchQueue.main.async {
      guard let scrollView = Self.frontScrollView() else { return }
      let top = -scrollView.adjustedContentInset.top
      ScrollAnimation.run(on: scrollView, from: scrollView.contentOffset.y, to: top, seconds: seconds)
    }
  }

  func scrollToFraction(fraction: Double, horizontal: Bool) throws {
    guard let scroll = Self.frontScrollView(horizontal: horizontal) else { return }
    let inset = scroll.adjustedContentInset
    let start = horizontal ? -inset.left : -inset.top
    let end = horizontal
      ? scroll.contentSize.width - scroll.bounds.width + inset.right
      : scroll.contentSize.height - scroll.bounds.height + inset.bottom
    let offset = start + (max(start, end) - start) * min(max(fraction, 0), 1)
    if horizontal { scroll.contentOffset.x = offset } else { scroll.contentOffset.y = offset }
  }

  func scrollWithListener(label: String, fraction: Double) throws -> Bool { false }

  func scrollMaskEdgeAlphas(horizontal: Bool) throws -> [Double] {
    guard let mask = Self.frontScrollView(horizontal: horizontal)?.superview?.layer.mask as? CAGradientLayer,
      let colors = mask.colors as? [CGColor], let first = colors.first, let last = colors.last
    else { return [] }
    return [Double(first.alpha), Double(last.alpha)]
  }

  func pressAt(x: Double, y: Double) throws -> Bool {
    guard let window = Self.keyWindow else { return false }
    var hit = window.hitTest(CGPoint(x: x, y: y), with: nil)
    while let view = hit {
      if let control = view as? UIControl {
        guard control.isEnabled else { return false }
        control.sendActions(for: .touchUpInside)
        return true
      }
      hit = view.superview
    }
    return false
  }

  func directGlassCapsules() throws -> Double {
    guard #available(iOS 26, *), let root = Self.frontView,
      let container = Self.find(in: root, where: {
        ($0 as? UIVisualEffectView)?.effect is UIGlassContainerEffect
      }) as? UIVisualEffectView else { return 0 }
    return Double(container.contentView.subviews.filter {
      ($0 as? UIVisualEffectView)?.effect is UIGlassEffect
    }.count)
  }

  func postReduceTransparencyChange() throws {
    #if DEBUG
    NotificationCenter.default.post(name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
    #endif
  }

  func firstSiblingWidth(label: String) throws -> Double? {
    guard let root = Self.frontView,
      let control = Self.find(in: root, where: { $0 is UIControl && $0.accessibilityLabel == label }),
      let first = control.superview?.subviews.first
    else { return nil }
    return Double(first.bounds.width)
  }

  func adjustStepper(label: String, increment: Bool, accessibility: Bool) throws -> Bool {
    guard Thread.isMainThread, let window = Self.keyWindow else { return false }
    func findHost(in view: UIView) -> UIView? {
      if view.isAccessibilityElement,
        view.accessibilityLabel == label,
        view.accessibilityTraits.contains(.adjustable),
        view.subviews.contains(where: { $0 is UIStepper })
      {
        return view
      }
      return view.subviews.lazy.compactMap { findHost(in: $0) }.first
    }

    guard let host = findHost(in: window) else { return false }
    if accessibility {
      if increment { host.accessibilityIncrement() } else { host.accessibilityDecrement() }
      return true
    }

    guard let stepper = host.subviews.compactMap({ $0 as? UIStepper }).first,
      stepper.isEnabled else { return false }
    let delta = increment ? stepper.stepValue : -stepper.stepValue
    let next = stepper.value + delta
    guard next >= stepper.minimumValue, next <= stepper.maximumValue else { return false }
    stepper.value = next
    stepper.sendActions(for: .valueChanged)
    return true
  }

  func tapNativeView(label: String, horizontalFraction: Double) throws -> Bool { false }

  func sampleGaugeArc(label: String, pauseAnimation: Bool) throws -> GaugeArcSample? {
    #if DEBUG
    guard Thread.isMainThread, let root = Self.frontView,
      let ring = Self.find(in: root, where: {
        $0.accessibilityLabel == label && $0.layer.sublayers?.filter { $0 is CAShapeLayer }.count == 2
      }),
      let arc = ring.layer.sublayers?.compactMap({ $0 as? CAShapeLayer }).last
    else { return nil }
    let target = Double(arc.strokeEnd)
    let displayed = Double(arc.presentation()?.strokeEnd ?? arc.strokeEnd)
    let animation = arc.animation(forKey: "strokeEnd") as? CABasicAnimation
    let start = (animation?.fromValue as? NSNumber)?.doubleValue
    // Keep an in-flight arc available across React commits on a slow simulator.
    if pauseAnimation, arc.speed != 0, let start,
      displayed > min(start, target), displayed < max(start, target)
    {
      let time = arc.convertTime(CACurrentMediaTime(), from: nil)
      arc.speed = 0
      arc.timeOffset = time
    }
    return GaugeArcSample(
      target: target,
      displayed: displayed,
      animationStart: start,
      strokeColor: arc.strokeColor?.components?.map { Double($0) } ?? []
    )
    #else
    return nil
    #endif
  }

  private func autoSkeletonHost(_ label: String) -> UIView? {
    guard let root = Self.frontView,
      let region = Self.find(in: root, where: { $0.accessibilityLabel == label })
    else { return nil }
    return Self.find(in: region, where: { String(describing: type(of: $0)) == "AutoSkeletonView" })
  }

  func configureAutoSkeletonFixture(label: String, fixture: String) throws -> Bool {
    guard let content = autoSkeletonHost(label)?.subviews.first else { return false }
    if fixture == "late" {
      guard let text = content.subviews.last as? UILabel else { return false }
      text.text = "Late content"
      return true
    }
    if fixture == "empty" {
      content.addSubview(UILabel(frame: CGRect(x: 16, y: 16, width: 100, height: 56)))
      return true
    }

    let clip = UIView(frame: CGRect(x: 16, y: 16, width: 64, height: 64))
    clip.clipsToBounds = true
    if fixture == "rounded" || fixture == "mask" {
      clip.layer.cornerRadius = 24
      clip.layer.cornerCurve = .continuous
    }
    if fixture == "mask" {
      let mask = CAShapeLayer()
      mask.frame = clip.bounds
      let path = CGMutablePath()
      path.addRect(clip.bounds)
      path.addEllipse(in: CGRect(x: 20, y: 20, width: 24, height: 24))
      mask.path = path
      mask.fillRule = .evenOdd
      clip.layer.mask = mask
    }
    clip.addSubview(UIImageView(frame: CGRect(x: -8, y: -8, width: 88, height: 88)))
    content.addSubview(clip)
    return true
  }

  func sampleAutoSkeleton(label: String) throws -> [Bool] {
    guard let host = autoSkeletonHost(label), host.bounds.width >= 112, host.bounds.height >= 100,
      let window = host.window
    else { return [] }
    let size = 112
    let origin = host.convert(.zero as CGPoint, to: window)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    let image = UIGraphicsImageRenderer(size: CGSize(width: size, height: size), format: format).image { _ in
      window.drawHierarchy(in: window.bounds.offsetBy(dx: -origin.x, dy: -origin.y), afterScreenUpdates: true)
    }
    guard let image = image.cgImage,
      let pixels = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
        bytesPerRow: size * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return [] }
    pixels.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size))
    guard let data = pixels.data?.assumingMemoryBound(to: UInt32.self) else { return [] }
    let background = data[4 * size + 4]
    func differs(_ x: Int, _ y: Int) -> Bool { data[y * size + x] != background }
    func animates(_ layer: CALayer, key: String) -> Bool {
      layer.animation(forKey: key) != nil || layer.sublayers?.contains { animates($0, key: key) } == true
    }
    let visible = (16..<80).contains { y in (16..<100).contains { differs($0, y) } }
    return [
      visible, differs(48, 28), differs(17, 17), differs(85, 48), differs(48, 48),
      animates(host.layer, key: "skeletonPulse"), animates(host.layer, key: "shimmer"),
    ]
  }

  func sampleShimmerMarker(label: String, mark: Bool) throws -> Bool? {
    #if DEBUG
    guard Thread.isMainThread, let root = Self.frontView,
      let skeleton = Self.find(in: root, where: { $0.accessibilityLabel == label })
    else { return nil }
    // Pulse lives on the host layer. The optional shimmer sweep lives on a gradient sublayer.
    let pulseKey = "skeletonPulse"
    let shimmerKey = "shimmer"
    guard let host = Self.find(in: skeleton, where: { view in
      view.layer.animation(forKey: pulseKey) != nil
        || view.layer.sublayers?.contains { $0.animation(forKey: shimmerKey) != nil } == true
    }) else { return nil }
    let layer: CALayer
    let key: String
    if host.layer.animation(forKey: pulseKey) != nil {
      layer = host.layer
      key = pulseKey
    } else if let gradient = host.layer.sublayers?.first(where: { $0.animation(forKey: shimmerKey) != nil }) {
      layer = gradient
      key = shimmerKey
    } else {
      return nil
    }
    guard let animation = layer.animation(forKey: key) else { return nil }
    let marker = "exampleSupportShimmerMarker"
    if mark {
      // Layer-owned animations are immutable: tag a copy and install it under the same key.
      guard let tagged = animation.copy() as? CAAnimation else { return nil }
      tagged.setValue(true, forKey: marker)
      layer.add(tagged, forKey: key)
      return true
    }
    return animation.value(forKey: marker) as? Bool ?? false
    #else
    return nil
    #endif
  }

  func sampleEffect(effect: String) throws -> EffectSample? {
    #if DEBUG
    guard Thread.isMainThread, let root = Self.frontView else { return nil }
    let key = "effectDiagnostics"
    guard
      let canvas = Self.find(in: root, where: { view in
        view.responds(to: NSSelectorFromString(key))
          && (view.value(forKey: key) as? NSDictionary)?["effect"] as? String == effect
      }),
      let values = canvas.value(forKey: key) as? NSDictionary
    else { return nil }
    func number(_ name: String) -> Double { (values[name] as? NSNumber)?.doubleValue ?? 0 }
    return EffectSample(
      running: (values["running"] as? Bool) ?? false,
      animated: (values["animated"] as? Bool) ?? false,
      frames: number("frames"),
      gpuMilliseconds: number("gpuMilliseconds"),
      level: number("level"),
      stage: number("stage"),
      head: number("head")
    )
    #else
    return nil
    #endif
  }

  func postEffectApplicationVisibility(backgrounded: Bool) throws {
    #if DEBUG
    let name = backgrounded ? UIApplication.didEnterBackgroundNotification : UIApplication.willEnterForegroundNotification
    NotificationCenter.default.post(name: name, object: UIApplication.shared)
    #endif
  }

  func adjustAccessibilityElement(label: String, increment: Bool) throws -> Bool {
    guard let root = Self.frontView,
      let element = Self.find(in: root, where: { $0.isAccessibilityElement && $0.accessibilityLabel == label })
    else { return false }
    if increment { element.accessibilityIncrement() } else { element.accessibilityDecrement() }
    return true
  }

  func accessibilityActionNames(label: String, fixtureAction: String?) throws -> [String] {
    guard let root = Self.frontView else { return [] }
    func findElement(in view: UIView) -> NSObject? {
      if view.isAccessibilityElement, view.accessibilityLabel == label { return view }
      if let element = view.accessibilityElements?.compactMap({ $0 as? UIAccessibilityElement })
        .first(where: { $0.isAccessibilityElement && $0.accessibilityLabel == label }) {
        return element
      }
      return view.subviews.lazy.compactMap { findElement(in: $0) }.first
    }
    guard let element = findElement(in: root) else { return [] }
    var actions = element.accessibilityCustomActions ?? []
    if let fixtureAction, !actions.contains(where: { $0.name == fixtureAction }) {
      actions.append(UIAccessibilityCustomAction(name: fixtureAction) { _ in true })
      element.accessibilityCustomActions = actions
    }
    return actions.map(\.name)
  }

  func accessibilityValueOf(label: String) throws -> String? {
    guard let root = Self.frontView else { return nil }
    return Self.find(in: root, where: { $0.isAccessibilityElement && $0.accessibilityLabel == label })?.accessibilityValue
  }

  func releaseHorizontalDrag(label: String, distance: Double, velocity: Double) throws -> Bool {
    guard let root = Self.frontView,
      let scroll = Self.find(in: root, where: { ($0 as? UIScrollView)?.accessibilityLabel == label }) as? UIScrollView,
      let delegate = scroll.delegate
    else { return false }
    delegate.scrollViewWillBeginDragging?(scroll)
    scroll.contentOffset.x += CGFloat(distance)
    var target = scroll.contentOffset
    delegate.scrollViewWillEndDragging?(scroll, withVelocity: CGPoint(x: velocity, y: 0), targetContentOffset: &target)
    scroll.contentOffset = target
    delegate.scrollViewDidEndDragging?(scroll, willDecelerate: false)
    return true
  }

  private var scriptedTouch: (control: UIControl, touch: ScriptedTouch)?

  func dispatchNativeTouch(label: String, phase: NativeTouchPhase, x: Double, y: Double) throws -> Bool {
    let target: UIControl
    if phase == .down {
      guard let root = Self.frontView, let control = Self.labeledControl(label, in: root) else { return false }
      target = control
    } else {
      guard let current = scriptedTouch else { return false }
      target = current.control
    }
    let point = CGPoint(x: target.bounds.width * CGFloat(x), y: target.bounds.height * CGFloat(y))
    switch phase {
    case .down:
      let touch = ScriptedTouch(point: point, in: target)
      guard target.beginTracking(touch, with: nil) else { return false }
      scriptedTouch = (target, touch)
    case .move:
      guard let touch = scriptedTouch?.touch else { return false }
      touch.move(to: point)
      if !target.continueTracking(touch, with: nil) {
        scriptedTouch = nil
        target.endTracking(touch, with: nil)
      }
    case .up:
      guard let touch = scriptedTouch?.touch else { return false }
      touch.move(to: point)
      scriptedTouch = nil
      target.endTracking(touch, with: nil)
    case .cancel:
      scriptedTouch = nil
      target.cancelTracking(with: nil)
    }
    return true
  }

  func nativeRangeSliderValues(label: String) throws -> [Double] {
    guard let root = Self.frontView, let control = Self.labeledControl(label, in: root) else { return [] }
    // The thumb positions are private to the kit's control; read its stored properties.
    var values: [String: Double] = [:]
    for child in Mirror(reflecting: control).children {
      if let name = child.label, let value = child.value as? CGFloat { values[name] = Double(value) }
    }
    guard let low = values["lowValue"], let high = values["highValue"] else { return [] }
    return [low, high]
  }

  /// A UIControl whose own label, or one of whose accessibility elements' labels, matches.
  private static func labeledControl(_ label: String, in root: UIView) -> UIControl? {
    find(in: root, where: { view in
      guard view is UIControl else { return false }
      if view.accessibilityLabel == label { return true }
      return view.accessibilityElements?.contains { ($0 as? NSObject)?.accessibilityLabel == label } ?? false
    }) as? UIControl
  }

  func hasNativeWindow(label: String) throws -> Bool { false }

  func performAccessibilityEscape() throws -> Bool {
    guard var controller = Self.keyWindow?.rootViewController else { return false }
    while let presented = controller.presentedViewController, !presented.isBeingDismissed { controller = presented }
    guard controller !== Self.keyWindow?.rootViewController else { return false }
    return controller.view.accessibilityPerformEscape()
  }

  func presentedControllerName() throws -> String? {
    guard var controller = Self.keyWindow?.rootViewController else { return nil }
    var presented: UIViewController?
    while let next = controller.presentedViewController, !next.isBeingDismissed {
      presented = next
      controller = next
    }
    return presented.map { String(describing: type(of: $0)) }
  }

  func spinDatePicker(field: String, value: Double) throws -> Bool {
    guard let picker = Self.presentedDatePicker, let wheels = Self.wheels(of: picker) else { return false }
    let unit: Calendar.Component
    switch field {
    case "year": unit = .year
    case "month": unit = .month
    case "day": unit = .day
    default: return false
    }
    guard let component = Self.wheelComponent(unit, of: picker, wheels: wheels) else { return false }
    // Each wheel lists consecutive values, so the target row is the current row plus the step.
    let current = Self.calendar(of: picker).component(unit, from: picker.date)
    let row = wheels.selectedRow(inComponent: component) + Int(value) - current
    // The target row must show the requested value before the wheel settles on it.
    guard row >= 0, row < wheels.numberOfRows(inComponent: component),
      let target = Self.wheelTitle(wheels, row: row, component: component),
      Self.title(target, matches: Int(value), unit, of: picker)
    else { return false }
    // A finger flick ends the same way: the column settles on the row and UIPickerView reports
    // the selection to its delegate. UIDatePicker composes the date from all of its wheels,
    // clamps the day to the month and sends .valueChanged itself.
    wheels.selectRow(row, inComponent: component, animated: false)
    wheels.delegate?.pickerView?(wheels, didSelectRow: row, inComponent: component)
    return true
  }

  func presentedDatePickerText() throws -> String? {
    guard let picker = Self.presentedDatePicker, let wheels = Self.wheels(of: picker) else { return nil }
    return (0..<wheels.numberOfComponents).map { component in
      Self.wheelTitle(wheels, row: wheels.selectedRow(inComponent: component), component: component) ?? "?"
    }.joined(separator: " ")
  }

  /// The UIPickerView that draws a wheels-style UIDatePicker's columns.
  private static func wheels(of picker: UIDatePicker) -> UIPickerView? {
    find(in: picker, where: { $0 is UIPickerView }) as? UIPickerView
  }

  /// The component whose selected title shows the picker's current value for `unit`.
  private static func wheelComponent(_ unit: Calendar.Component, of picker: UIDatePicker, wheels: UIPickerView) -> Int? {
    let current = calendar(of: picker).component(unit, from: picker.date)
    return (0..<wheels.numberOfComponents).first { component in
      wheelTitle(wheels, row: wheels.selectedRow(inComponent: component), component: component)
        .map { title($0, matches: current, unit, of: picker) } ?? false
    }
  }

  private static func title(_ title: String, matches value: Int, _ unit: Calendar.Component, of picker: UIDatePicker) -> Bool {
    if unit == .month {
      let formatter = DateFormatter()
      formatter.locale = picker.locale ?? .current
      return formatter.standaloneMonthSymbols.firstIndex(of: title) == value - 1
        || formatter.monthSymbols.firstIndex(of: title) == value - 1
    }
    return Int(title.filter(\.isNumber)) == value
  }

  /// The text a wheel row shows, through the delegate's title or row view as UIPickerView asks for it.
  private static func wheelTitle(_ wheels: UIPickerView, row: Int, component: Int) -> String? {
    if let title = wheels.delegate?.pickerView?(wheels, titleForRow: row, forComponent: component) { return title }
    if let title = wheels.delegate?.pickerView?(wheels, attributedTitleForRow: row, forComponent: component) {
      return title.string
    }
    let view = wheels.view(forRow: row, forComponent: component)
      ?? wheels.delegate?.pickerView?(wheels, viewForRow: row, forComponent: component, reusing: nil)
    return view.flatMap(labelText)
  }

  private static func labelText(in view: UIView) -> String? {
    if let label = view as? UILabel, let text = label.text, !text.isEmpty { return text }
    return view.subviews.lazy.compactMap(labelText).first
  }

  func presentedDatePickerValue() throws -> String? {
    guard let picker = Self.presentedDatePicker else { return nil }
    let calendar = Self.calendar(of: picker)
    let parts = calendar.dateComponents([.year, .month, .day], from: picker.date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 1, parts.month ?? 1, parts.day ?? 1)
  }

  /// The picker's day boundaries: Gregorian in the picker's time zone. `picker.calendar` reports
  /// the device zone, while UIDatePicker snaps dates to the start of day in `picker.timeZone`.
  private static func calendar(of picker: UIDatePicker) -> Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = picker.timeZone ?? .current
    return calendar
  }

  private static var presentedDatePicker: UIDatePicker? {
    guard let root = frontView else { return nil }
    return find(in: root, where: { $0 is UIDatePicker }) as? UIDatePicker
  }

  private static func find(in view: UIView, where matches: (UIView) -> Bool) -> UIView? {
    if matches(view) { return view }
    for child in view.subviews {
      if let match = find(in: child, where: matches) { return match }
    }
    return nil
  }

  private static var keyWindow: UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow)
  }

  private static var frontView: UIView? {
    guard var controller = keyWindow?.rootViewController else { return nil }
    while let presented = controller.presentedViewController, !presented.isBeingDismissed {
      controller = presented
    }
    return controller.view
  }

  /// The largest visible scroll view on the requested axis.
  private static func frontScrollView(horizontal: Bool = false) -> UIScrollView? {
    guard let frontView else { return nil }
    var best: UIScrollView?
    var bestArea: CGFloat = 0
    func visit(_ view: UIView) {
      guard !view.isHidden, view.alpha > 0.01, let window = view.window else { return }
      if let scroll = view as? UIScrollView, !(scroll is UITextView) {
        let overflow = horizontal
          ? scroll.contentSize.width - scroll.bounds.width
          : scroll.contentSize.height - scroll.bounds.height
        let frame = scroll.convert(scroll.bounds, to: nil).intersection(window.bounds)
        let area = frame.width * frame.height
        if overflow > 0 && area > bestArea {
          best = scroll
          bestArea = area
        }
      }
      view.subviews.forEach(visit)
    }
    visit(frontView)
    return best
  }
}

/// A touch at a scripted point, for driving a UIControl's own touch tracking in harness tests.
private final class ScriptedTouch: UITouch {
  private var point: CGPoint
  private var previous: CGPoint
  private weak var owner: UIView?

  init(point: CGPoint, in owner: UIView) {
    self.point = point
    self.previous = point
    self.owner = owner
    super.init()
  }

  func move(to next: CGPoint) {
    previous = point
    point = next
  }

  override func location(in view: UIView?) -> CGPoint { convert(point, to: view) }
  override func previousLocation(in view: UIView?) -> CGPoint { convert(previous, to: view) }
  override var view: UIView? { owner }
  override var window: UIWindow? { owner?.window }

  private func convert(_ point: CGPoint, to view: UIView?) -> CGPoint {
    guard let owner else { return point }
    return owner.convert(point, to: view)
  }
}

/// Frame-synchronous easing on the display link, so recycled cells load during the scroll.
private final class ScrollAnimation: NSObject {
  private static var current: ScrollAnimation?
  private weak var scrollView: UIScrollView?
  private let from: CGFloat
  private let to: CGFloat
  private let duration: CFTimeInterval
  private var startTime: CFTimeInterval = 0
  private var link: CADisplayLink?

  private init(scrollView: UIScrollView, from: CGFloat, to: CGFloat, duration: CFTimeInterval) {
    self.scrollView = scrollView
    self.from = from
    self.to = to
    self.duration = max(duration, 0.016)
  }

  static func run(on scrollView: UIScrollView, from: CGFloat, to: CGFloat, seconds: Double) {
    current?.stop()
    let minimum = -scrollView.adjustedContentInset.top
    let maximum = max(
      minimum,
      scrollView.contentSize.height - scrollView.bounds.height + scrollView.adjustedContentInset.bottom)
    let animation = ScrollAnimation(
      scrollView: scrollView, from: from, to: min(max(to, minimum), maximum), duration: seconds)
    current = animation
    animation.start()
  }

  private func start() {
    let link = CADisplayLink(target: self, selector: #selector(step(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  private func stop() {
    link?.invalidate()
    link = nil
    if Self.current === self { Self.current = nil }
  }

  @objc private func step(_ link: CADisplayLink) {
    guard let scrollView else { return stop() }
    if startTime == 0 { startTime = link.timestamp }
    let progress = min(1, (link.timestamp - startTime) / duration)
    // Smootherstep: zero velocity and acceleration at both ends.
    let eased = progress * progress * progress * (progress * (progress * 6 - 15) + 10)
    scrollView.contentOffset.y = from + (to - from) * eased
    if progress >= 1 { stop() }
  }
}
