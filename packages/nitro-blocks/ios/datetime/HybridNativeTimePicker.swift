internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Hosts an embedded time control and reports its natural size to the layout.
private final class EmbeddedTimeHost: UIView {
  var control: UIView? {
    didSet {
      oldValue?.removeFromSuperview()
      if let control { addSubview(control) }
      invalidateIntrinsicContentSize()
    }
  }

  override var intrinsicContentSize: CGSize {
    control?.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize) ?? .zero
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let control else { return }
    if control is UIPickerView || (control as? UIDatePicker)?.datePickerStyle == .wheels {
      control.frame = bounds
    } else {
      let size = control.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
      control.frame = CGRect(x: 0, y: 0, width: min(size.width, bounds.width), height: bounds.height)
    }
  }

  func measure(on node: borrowing LayoutNode) {
    let pointer = Unmanaged.passUnretained(self).toOpaque()
    NLSetMeasureCallback(node.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let host = Unmanaged<EmbeddedTimeHost>.fromOpaque(pointer).takeUnretainedValue()
      let size = host.intrinsicContentSize
      let naturalWidth = Float(ceil(max(0, size.width)))
      let naturalHeight = Float(ceil(max(0, size.height)))
      return NLSize(
        width: widthMode == NLMeasureExactly ? width : widthMode == NLMeasureAtMost ? min(width, naturalWidth) : naturalWidth,
        height: heightMode == NLMeasureExactly ? height : heightMode == NLMeasureAtMost ? min(height, naturalHeight) : naturalHeight
      )
    }
  }
}

/// The time control. `field` presents wheels in a card from a field button; `compact`, `wheels`
/// and `inline` embed `UIDatePicker` in that style. With seconds, three wheels replace it.
final class HybridNativeTimePicker: HybridNativeTimePickerSpec {
  typealias AllowedChildrenType = Never

  private let container = UIView()
  private let trigger = PresentationTrigger()
  private let embedded = EmbeddedTimeHost()
  var view: UIView { container }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var variant = "field"
  var open = false
  var disabled = false
  var label = ""
  var hint: String?
  var displayValue = ""
  var textColor: Double?
  var tintColor: Double?
  var fontSize: Double = 17
  var fontAsset: String?
  var fontWeight: String?
  var onIntrinsicSizeChange: (any Callback<(), Void>)?
  var time: String?
  var minimum: String?
  var maximum: String?
  var minuteInterval: Double = 1
  var seconds = false
  var hourCycle = "h23"
  var locale = ""
  var inputMode = "dial"
  var confirmLabel = ""
  var cancelLabel = ""
  var hourLabel = ""
  var minuteLabel = ""
  var secondLabel = ""
  var dark = false
  var animatePresentation = true
  var onOpen: (any Callback<(), Void>)?
  var onCancel: (any Callback<(), Void>)?
  var onTime: (any Callback<String, Void>)?
  var onConfirm: (any Callback<String, Void>)?

  private var presentation: NativePresentation?
  private var presentedControl: UIView?
  private var embeddedKey = ""

  override init() throws {
    try super.init()
    container.addSubview(trigger)
    container.addSubview(embedded)
    trigger.addAction(UIAction { [weak self] _ in self?.call(self?.onOpen) }, for: .touchUpInside)
    trigger.sizeChanged = { [weak self] in
      if let self { NLMarkDirty(self.layoutNode.ref) }
    }
    trigger.contentSizeChanged = { [weak self] in self?.call(self?.onIntrinsicSizeChange) }
    trigger.changedWindow = { [weak self] in
      guard let self else { return }
      if self.trigger.window == nil { self.close(animated: false) }
      else { self.scheduleUpdate() }
    }
  }

  private var isPresented: Bool { variant == "field" }

  func setFrame(frame: Frame) throws {
    container.frame = CGRect(x: frame.x, y: frame.y, width: frame.width, height: frame.height)
    trigger.frame = container.bounds
    embedded.frame = container.bounds
  }

  func afterUpdate() {
    presentation?.controller.overrideUserInterfaceStyle = dark ? .dark : .light
    trigger.isHidden = !isPresented
    embedded.isHidden = isPresented
    if isPresented {
      trigger.measure(on: layoutNode)
      trigger.updatePicker(
        label: label, value: displayValue, hint: hint, disabled: disabled, textColor: textColor,
        fontSize: fontSize, fontAsset: fontAsset, fontWeight: fontWeight, dark: dark, icon: "clock"
      )
      embedded.control = nil
      embeddedKey = ""
      scheduleUpdate()
    } else {
      embedded.measure(on: layoutNode)
      close(animated: false)
      updateEmbedded()
    }
  }

  // MARK: Embedded

  private func updateEmbedded() {
    let key = "\(variant)|\(seconds)|\(hourCycle)|\(locale)|\(Int(minuteInterval))"
    if key != embeddedKey {
      embeddedKey = key
      embedded.control = makeControl(style: variant == "inline" ? .inline : variant == "compact" ? .compact : .wheels) { [weak self] value in
        self?.call(self?.onTime, CivilClock.text(value))
      }
      NLMarkDirty(layoutNode.ref)
    }
    if let control = embedded.control {
      control.overrideUserInterfaceStyle = dark ? .dark : .light
      apply(to: control, animated: animatePresentation)
    }
  }

  // MARK: Controls

  private func makeControl(style: UIDatePickerStyle, onChange: @escaping (Int) -> Void) -> UIView {
    if seconds {
      let wheels = TimeWheels()
      wheels.onChange = { [weak self] value in
        guard let self, !self.disabled else { return }
        onChange(value)
      }
      return wheels
    }
    let picker = UIDatePicker()
    picker.datePickerMode = .time
    picker.preferredDatePickerStyle = style
    picker.calendar = CivilClock.calendar
    picker.timeZone = CivilClock.calendar.timeZone
    picker.addAction(UIAction { [weak self, weak picker] _ in
      guard let self, !self.disabled, let picker else { return }
      onChange(CivilClock.seconds(of: picker.date))
    }, for: .valueChanged)
    return picker
  }

  private func apply(to control: UIView, animated: Bool) {
    let lower = CivilClock.seconds(minimum) ?? 0
    let upper = CivilClock.seconds(maximum) ?? 86_399
    let current = CivilClock.seconds(time)
    control.accessibilityHint = hint
    if let tint = tintColor { control.tintColor = UIColor(rgba: UInt32(tint)) }
    if let wheels = control as? TimeWheels {
      wheels.twelveHour = hourCycle == "h12"
      wheels.minuteInterval = max(1, Int(minuteInterval))
      wheels.limits = (lower, upper)
      wheels.labels = (hourLabel, minuteLabel, secondLabel)
      let formatter = DateFormatter()
      formatter.locale = Locale(identifier: locale)
      wheels.dayPeriods = [formatter.amSymbol ?? "AM", formatter.pmSymbol ?? "PM"]
      wheels.numberFormatter.locale = Locale(identifier: locale)
      wheels.isUserInteractionEnabled = !disabled
      wheels.alpha = disabled ? 0.45 : 1
      if let current, current != wheels.seconds { wheels.show(current, animated: false) }
      return
    }
    guard let picker = control as? UIDatePicker else { return }
    picker.accessibilityLabel = label
    picker.isEnabled = !disabled
    picker.locale = CivilClock.locale(locale, hourCycle: hourCycle)
    picker.minuteInterval = max(1, Int(minuteInterval))
    picker.minimumDate = minimum == nil ? nil : CivilClock.date(lower)
    picker.maximumDate = maximum == nil ? nil : CivilClock.date(upper)
    if let current, CivilClock.seconds(of: picker.date) != current {
      picker.setDate(CivilClock.date(current), animated: animated && picker.window != nil)
    }
  }

  // MARK: Presented

  private func scheduleUpdate() {
    DispatchQueue.main.async { [weak self] in self?.updatePresentation() }
  }

  private func updatePresentation() {
    guard isPresented, open, trigger.window != nil, time != nil else {
      close(animated: animatePresentation)
      return
    }
    if presentation?.ending == true { return }
    if let control = presentedControl {
      apply(to: control, animated: true)
      (presentation?.controller as? PickerPresentation)?.done.isEnabled = !disabled
      return
    }
    guard let presenter = trigger.availablePresenter else { return }
    let control = makeControl(style: .wheels) { [weak self] value in
      self?.call(self?.onTime, CivilClock.text(value))
    }
    control.heightAnchor.constraint(equalToConstant: 216).isActive = true
    apply(to: control, animated: false)
    let controller = PickerPresentation(
      content: control, title: label, doneLabel: confirmLabel, cancelLabel: cancelLabel,
      onDone: { [weak self, weak control] in
        guard let self, !self.disabled, let control else { return }
        let value = (control as? TimeWheels)?.seconds ?? (control as? UIDatePicker).map { CivilClock.seconds(of: $0.date) } ?? 0
        self.call(self.onConfirm, CivilClock.text(value))
      },
      onCancel: { [weak self] in self?.call(self?.onCancel) }
    )
    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    controller.done.isEnabled = !disabled
    presentedControl = control
    presentation = NativePresentation(controller)
    presenter.present(controller, animated: animatePresentation)
  }

  private func close(animated: Bool) {
    presentation?.dismiss(animated: animated) { [weak self] in
      guard let self else { return }
      self.presentation = nil
      self.presentedControl = nil
      if !self.open { self.trigger.restorePresentationFocus() }
      if self.isPresented { self.scheduleUpdate() }
    }
  }

  private func call(_ callback: (any Callback<(), Void>)?) {
    do { try callback?.callSync() } catch { UIErrorHandler.report(error) }
  }

  private func call(_ callback: (any Callback<String, Void>)?, _ value: String) {
    do { try callback?.callSync(value) } catch { UIErrorHandler.report(error) }
  }
}
