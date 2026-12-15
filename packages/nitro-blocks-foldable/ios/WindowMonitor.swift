internal import Foundation
internal import UIKit

/// A transparent view at the back of the observed window. Its layout and trait callbacks are the
/// change signal: NitroUI owns the scene delegate, so the module cannot rely on scene callbacks.
private final class WindowProbe: UIView {
  var onChange: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true
    backgroundColor = .clear
    autoresizingMask = [.flexibleWidth, .flexibleHeight]
    if #available(iOS 17.0, *) {
      registerForTraitChanges([UITraitHorizontalSizeClass.self, UITraitVerticalSizeClass.self]) {
        (probe: WindowProbe, _: UITraitCollection) in probe.onChange?()
      }
      #if canImport(UIKit, _version: 9127.1)
      if #available(iOS 27.1, *) {
        registerForTraitChanges(UITraitCollection.systemTraitsAffectingVerticalBarEdge) {
          (probe: WindowProbe, _: UITraitCollection) in probe.onChange?()
        }
      }
      #endif
    }
  }

  required init?(coder: NSCoder) { nil }

  override func layoutSubviews() {
    super.layoutSubviews()
    onChange?()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    onChange?()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if #unavailable(iOS 17.0) { onChange?() }
  }
}

/// Watches the active window scene's key window, never `UIScreen.main`, which is wrong on a device
/// with two displays. Every call happens on the main thread, where NitroUI runs JavaScript.
final class WindowMonitor {
  static let shared = WindowMonitor()

  private var stateObservers: [Int: (NativeWindowState) -> Void] = [:]
  private var angleObservers: [Int: (HingeAngleReading) -> Void] = [:]
  private var nextObserver = 0
  private var started = false
  private var notifications: [NSObjectProtocol] = []
  private weak var window: UIWindow?
  private var probe: WindowProbe?
  private var hingeInteraction: AnyObject?
  private var lastAngle: HingeAngleReading?
  private var lastState: NativeWindowState?
  private var updateWork: DispatchWorkItem?
  private var settleWork: DispatchWorkItem?

  private init() {}

  // MARK: Observers

  func currentState() -> NativeWindowState {
    let current = activeWindow()
    return computeState(window: current, hinge: readHinge(in: current))
  }

  func currentAngle() -> HingeAngleReading? {
    readHinge(in: activeWindow())
  }

  func observeState(_ observer: @escaping (NativeWindowState) -> Void) -> () -> Void {
    let id = register(observer, in: &stateObservers)
    start()
    return { [weak self] in
      self?.stateObservers.removeValue(forKey: id)
      self?.stopIfIdle()
    }
  }

  func observeAngle(_ observer: @escaping (HingeAngleReading) -> Void) -> () -> Void {
    let id = register(observer, in: &angleObservers)
    start()
    if let lastAngle { observer(lastAngle) }
    return { [weak self] in
      self?.angleObservers.removeValue(forKey: id)
      self?.stopIfIdle()
    }
  }

  private func register<Value>(_ observer: @escaping (Value) -> Void, in observers: inout [Int: (Value) -> Void]) -> Int {
    nextObserver += 1
    observers[nextObserver] = observer
    return nextObserver
  }

  // MARK: Window binding

  private func start() {
    guard !started else {
      if window == nil { bind() }
      return
    }
    started = true
    let center = NotificationCenter.default
    for name in [UIScene.didActivateNotification, UIWindow.didBecomeKeyNotification, UIScene.willEnterForegroundNotification] {
      notifications.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        self?.bind()
      })
    }
    bind()
  }

  private func stopIfIdle() {
    guard started, stateObservers.isEmpty, angleObservers.isEmpty else { return }
    started = false
    for observer in notifications { NotificationCenter.default.removeObserver(observer) }
    notifications.removeAll()
    updateWork?.cancel()
    updateWork = nil
    unbind()
    lastState = nil
  }

  private func activeWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let scene =
      scenes.first { $0.activationState == .foregroundActive }
      ?? scenes.first { $0.activationState == .foregroundInactive }
      ?? scenes.first
    guard let scene else { return nil }
    // Alerts and other overlay windows can be key; the app's content lives in a normal-level window.
    let normal = scene.windows.filter { $0.windowLevel == .normal && !$0.isHidden }
    return normal.first { $0.isKeyWindow } ?? normal.first
  }

  private func bind() {
    guard started else { return }
    let next = activeWindow()
    if next !== window { unbind() }
    guard let next else {
      scheduleUpdate()
      return
    }
    if next !== window {
      window = next
      let probe = WindowProbe(frame: next.bounds)
      probe.onChange = { [weak self] in self?.scheduleUpdate() }
      next.insertSubview(probe, at: 0)
      self.probe = probe
      attachHinge(to: next)
    }
    scheduleUpdate()
  }

  private func unbind() {
    settleWork?.cancel()
    settleWork = nil
    probe?.onChange = nil
    probe?.removeFromSuperview()
    probe = nil
    #if canImport(UIKit, _version: 9127.1)
    if #available(iOS 27.1, *), let interaction = hingeInteraction as? UIHingeInteraction {
      hingeInteraction = nil
      window?.removeInteraction(interaction)
    }
    #endif
    hingeInteraction = nil
    window = nil
    lastAngle = nil
  }

  // MARK: Hinge

  private func readHinge(in window: UIWindow?) -> HingeAngleReading? {
    if started, let window, window === self.window { return lastAngle }
    #if canImport(UIKit, _version: 9127.1)
    if #available(iOS 27.1, *), let window {
      // UIKit supplies an initial update on attachment. Sample without keeping an interaction
      // alive between renders. An asynchronous first update is picked up by the subscription.
      var reading: HingeAngleReading?
      let interaction = UIHingeInteraction { _, update in
        if let hinge = update.hinge { reading = Self.reading(for: hinge) }
      }
      window.addInteraction(interaction)
      window.removeInteraction(interaction)
      return reading
    }
    #endif
    return nil
  }

  private func attachHinge(to window: UIWindow) {
    #if canImport(UIKit, _version: 9127.1)
    if #available(iOS 27.1, *) {
      let interaction = UIHingeInteraction { [weak self] interaction, update in
        guard let self, self.hingeInteraction === interaction else { return }
        self.hingeDidUpdate(update.hinge.map(Self.reading))
      }
      hingeInteraction = interaction
      window.addInteraction(interaction)
    }
    #endif
  }

  #if canImport(UIKit, _version: 9127.1)
  @available(iOS 27.1, *)
  private static func reading(for hinge: UIHinge) -> HingeAngleReading {
    let status: HingeStatus
    switch hinge.status {
    case .closed: status = .closed
    case .partiallyOpen: status = .partiallyopen
    case .fullyOpen: status = .fullyopen
    default: status = .unknown
    }
    return HingeAngleReading(angle: Double(hinge.angle) * 180 / .pi, status: status)
  }
  #endif

  private func hingeDidUpdate(_ reading: HingeAngleReading?) {
    let changed = reading?.status != lastAngle?.status
    lastAngle = reading
    if let reading {
      for observer in Array(angleObservers.values) { observer(reading) }
    }
    guard started, changed else { return }
    scheduleUpdate()
    // The fold region can settle a moment after the status changes.
    settleWork?.cancel()
    let settle = DispatchWorkItem { [weak self] in self?.scheduleUpdate() }
    settleWork = settle
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: settle)
  }

  // MARK: State

  private func scheduleUpdate() {
    guard started, updateWork == nil else { return }
    let update = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.updateWork = nil
      let state = self.computeState(window: self.window, hinge: self.lastAngle)
      if let previous = self.lastState, previous.isSame(as: state) { return }
      self.lastState = state
      for observer in Array(self.stateObservers.values) { observer(state) }
    }
    updateWork = update
    DispatchQueue.main.async(execute: update)
  }

  private func computeState(window: UIWindow?, hinge: HingeAngleReading?) -> NativeWindowState {
    guard let window else {
      return NativeWindowState(
        width: 0, height: 0, scale: 1, hingeStatus: .unknown, hasHinge: false,
        systemWidthClass: .unspecified, verticalBarEdge: .unspecified, displayFeatures: [], occlusions: [], layoutDirection: .ltr
      )
    }
    let hingeStatus = hinge?.status ?? .unknown
    let bounds = window.bounds
    let traits = window.traitCollection
    var features: [DisplayFeature] = []
    var occlusions: [LayoutRect] = []
    var barEdge: VerticalBarEdge = .unspecified
    #if canImport(UIKit, _version: 9127.1)
    if #available(iOS 27.1, *) {
      // Inactive division regions are the fold while the device lies flat. The simulator keeps the
      // region inactive in some half-open orientations, so a partially open hinge also separates,
      // as a half-open FoldingFeature does on Android.
      let halfOpen = hingeStatus == .partiallyopen
      for region in window.reservedRegions(kind: .division, options: [.includeInactive]) {
        let frame = region.frame
        let separating = region.isActive || halfOpen
        features.append(
          DisplayFeature(
            kind: .fold,
            bounds: LayoutRect(frame),
            margins: LayoutInsets(
              top: Double(region.margins.top), left: Double(region.margins.left),
              bottom: Double(region.margins.bottom), right: Double(region.margins.right)
            ),
            orientation: frame.width > frame.height ? .horizontal : .vertical,
            state: separating ? .halfopened : .flat,
            occlusionType: OcclusionType.none,
            isSeparating: separating
          ))
      }
      occlusions = window.reservedRegions(kind: .occlusion).map { LayoutRect($0.frame) }
      switch traits.verticalBarEdge {
      case .leading: barEdge = .leading
      case .trailing: barEdge = .trailing
      default: barEdge = .unspecified
      }
    }
    #endif
    let sizeClass: SystemSizeClass
    switch traits.horizontalSizeClass {
    case .compact: sizeClass = .compact
    case .regular: sizeClass = .regular
    default: sizeClass = .unspecified
    }
    return NativeWindowState(
      width: Double(bounds.width),
      height: Double(bounds.height),
      scale: Double(window.windowScene?.screen.scale ?? traits.displayScale),
      hingeStatus: hingeStatus,
      hasHinge: hinge != nil || !features.isEmpty,
      systemWidthClass: sizeClass,
      verticalBarEdge: barEdge,
      displayFeatures: features,
      occlusions: occlusions,
      layoutDirection: window.effectiveUserInterfaceLayoutDirection == .rightToLeft ? .rtl : .ltr
    )
  }
}

extension LayoutRect {
  init(_ rect: CGRect) {
    self.init(x: Double(rect.minX), y: Double(rect.minY), width: Double(rect.width), height: Double(rect.height))
  }

  func isSame(as other: LayoutRect) -> Bool {
    x == other.x && y == other.y && width == other.width && height == other.height
  }
}

extension NativeWindowState {
  /// Layout passes fire often; observers hear only about real changes.
  func isSame(as other: NativeWindowState) -> Bool {
    guard width == other.width, height == other.height, scale == other.scale,
      hingeStatus == other.hingeStatus, hasHinge == other.hasHinge,
      systemWidthClass == other.systemWidthClass, verticalBarEdge == other.verticalBarEdge,
      layoutDirection == other.layoutDirection,
      displayFeatures.count == other.displayFeatures.count, occlusions.count == other.occlusions.count
    else { return false }
    for (a, b) in zip(displayFeatures, other.displayFeatures) {
      guard a.kind == b.kind, a.bounds.isSame(as: b.bounds), a.orientation == b.orientation,
        a.state == b.state, a.isSeparating == b.isSeparating, a.occlusionType == b.occlusionType,
        a.margins.top == b.margins.top, a.margins.left == b.margins.left,
        a.margins.bottom == b.margins.bottom, a.margins.right == b.margins.right
      else { return false }
    }
    return zip(occlusions, other.occlusions).allSatisfy { $0.isSame(as: $1) }
  }
}
