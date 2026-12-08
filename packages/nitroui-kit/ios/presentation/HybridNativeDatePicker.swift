internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeDatePicker: HybridNativeDatePickerSpec {
  typealias AllowedChildrenType = Never

  private let trigger = PresentationTrigger()
  var view: UIView { trigger }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var open = false
  var disabled = false
  var label = ""
  var hint: String?
  var displayValue = ""
  var textColor: Double?
  var fontSize: Double = 17
  var fontAsset: String?
  var fontWeight: String?
  var onIntrinsicSizeChange: (any Callback<(), Void>)?
  var draftDate: String?
  var minimum: String?
  var maximum: String?
  var confirmLabel = ""
  var cancelLabel = ""
  var dark = false
  var animatePresentation = true
  var onOpen: (any Callback<(), Void>)?
  var onCancel: (any Callback<(), Void>)?
  var onDate: (any Callback<String, Void>)?
  var onConfirm: (any Callback<String, Void>)?

  private var presentation: NativePresentation?
  private var picker: UIDatePicker?
  private let calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .gmt
    return calendar
  }()

  override init() throws {
    try super.init()
    trigger.addAction(UIAction { [weak self] _ in try? self?.onOpen?.callSync() }, for: .touchUpInside)
    trigger.measure(on: layoutNode)
    trigger.sizeChanged = { [weak self] in
      if let self { NLMarkDirty(self.layoutNode.ref) }
    }
    trigger.contentSizeChanged = { [weak self] in try? self?.onIntrinsicSizeChange?.callSync() }
    trigger.changedWindow = { [weak self] in
      guard let self else { return }
      if self.trigger.window == nil { self.close(animated: false) }
      else { self.scheduleUpdate() }
    }
  }

  func afterUpdate() {
    trigger.updatePicker(label: label, value: displayValue, hint: hint, disabled: disabled, textColor: textColor, fontSize: fontSize, fontAsset: fontAsset, fontWeight: fontWeight, dark: dark, icon: "calendar")
    presentation?.controller.overrideUserInterfaceStyle = dark ? .dark : .light
    scheduleUpdate()
  }

  private func scheduleUpdate() {
    DispatchQueue.main.async { [weak self] in self?.updatePresentation() }
  }

  private func updatePresentation() {
    guard open, trigger.window != nil, let date = parse(draftDate) else {
      close(animated: animatePresentation)
      return
    }
    if presentation?.ending == true { return }
    if let picker {
      update(picker, date: date)
      (presentation?.controller as? PickerPresentation)?.done.isEnabled = !disabled && inBounds(date)
      return
    }
    guard let presenter = trigger.availablePresenter else { return }
    let control = UIDatePicker()
    control.preferredDatePickerStyle = .wheels
    control.datePickerMode = .date
    control.calendar = calendar
    control.timeZone = calendar.timeZone
    control.accessibilityLabel = label
    control.accessibilityHint = hint
    control.heightAnchor.constraint(equalToConstant: 172).isActive = true
    control.addAction(UIAction { [weak self, weak control] _ in
      guard let self, !self.disabled, let control else { return }
      try? self.onDate?.callSync(self.civilDay(control.date))
    }, for: .valueChanged)
    update(control, date: date)

    let controller = PickerPresentation(
      content: control, title: label, doneLabel: confirmLabel, cancelLabel: cancelLabel,
      onDone: { [weak self, weak control] in
        guard let self, !self.disabled, let control else { return }
        try? self.onConfirm?.callSync(self.civilDay(control.date))
      },
      onCancel: { [weak self] in try? self?.onCancel?.callSync() }
    )
    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    controller.done.isEnabled = !disabled && inBounds(date)
    picker = control
    presentation = NativePresentation(controller)
    presenter.present(controller, animated: animatePresentation)
  }

  private func close(animated: Bool) {
    presentation?.dismiss(animated: animated) { [weak self] in
      guard let self else { return }
      self.presentation = nil
      self.picker = nil
      if !self.open { self.trigger.restorePresentationFocus() }
      self.scheduleUpdate()
    }
  }

  private func update(_ picker: UIDatePicker, date: Date) {
    picker.isEnabled = !disabled
    // Year, month, and day wheels spin independently. UIDatePicker's minimum/maximumDate
    // enforce bounds on the combined date, which snaps the day/month when the user only
    // wanted to change the year. Enforce bounds only at confirm time via inBounds(_:).
    if picker.minimumDate != nil { picker.minimumDate = nil }
    if picker.maximumDate != nil { picker.maximumDate = nil }
    if !calendar.isDate(picker.date, inSameDayAs: date) {
      picker.setDate(date, animated: false)
    }
  }

  private func parse(_ date: String?) -> Date? {
    guard let fields = date?.split(separator: "-").compactMap({ Int($0) }), fields.count == 3 else { return nil }
    return calendar.date(from: DateComponents(year: fields[0], month: fields[1], day: fields[2]))
  }

  private func inBounds(_ date: Date) -> Bool {
    if let lower = parse(minimum), date < lower { return false }
    if let upper = parse(maximum), date > upper { return false }
    return true
  }

  private func civilDay(_ date: Date) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 1, parts.month ?? 1, parts.day ?? 1)
  }
}
