internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class SelectWheel: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
  let view = UIPickerView()
  var choices: [SelectChoice] = []
  var selectedKey: String?
  /// False when the theme reduces motion; the wheel then jumps back from a disabled row.
  var animated = true

  override init() {
    super.init()
    view.dataSource = self
    view.delegate = self
    view.heightAnchor.constraint(equalToConstant: 170).isActive = true
  }

  func reset(choices: [SelectChoice], selected: String?) {
    self.choices = choices
    let row = choices.firstIndex { $0.key == selected && !$0.disabled }
      ?? choices.firstIndex { !$0.disabled }
    selectedKey = row.map { choices[$0].key }
    view.reloadAllComponents()
    if let row { view.selectRow(row, inComponent: 0, animated: false) }
  }

  func numberOfComponents(in pickerView: UIPickerView) -> Int { 1 }
  func pickerView(_ pickerView: UIPickerView, numberOfRowsInComponent component: Int) -> Int {
    choices.count
  }

  func pickerView(_ pickerView: UIPickerView, viewForRow row: Int, forComponent component: Int, reusing view: UIView?) -> UIView {
    let choice = choices[row]
    let label = (view as? UILabel) ?? UILabel()
    label.font = .preferredFont(forTextStyle: .body)
    label.adjustsFontForContentSizeCategory = true
    label.textAlignment = .center
    label.text = choice.label
    label.textColor = choice.disabled ? .tertiaryLabel : .label
    label.accessibilityTraits = choice.disabled ? [.staticText, .notEnabled] : .staticText
    return label
  }

  func pickerView(_ pickerView: UIPickerView, didSelectRow row: Int, inComponent component: Int) {
    let choice = choices[row]
    if choice.disabled {
      if let previous = choices.firstIndex(where: { $0.key == selectedKey }) {
        pickerView.selectRow(previous, inComponent: component, animated: animated)
      }
    } else {
      selectedKey = choice.key
    }
  }
}

final class HybridNativeSelect: HybridNativeSelectSpec {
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
  var selection: String?
  var choices: [SelectChoice] = []
  var doneLabel = ""
  var cancelLabel = ""
  var dark = false
  var animatePresentation = true
  var onOpen: (any Callback<(), Void>)?
  var onClose: (any Callback<(), Void>)?
  var onSelect: (any Callback<String, Void>)?

  private var presentation: NativePresentation?
  private var wheel: SelectWheel?
  private var renderedChoices: [SelectChoice] = []
  private var renderedSelection: String?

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
    trigger.updatePicker(label: label, value: displayValue, hint: hint, disabled: disabled, textColor: textColor, fontSize: fontSize, fontAsset: fontAsset, fontWeight: fontWeight, dark: dark)
    presentation?.controller.overrideUserInterfaceStyle = dark ? .dark : .light
    scheduleUpdate()
  }

  private func scheduleUpdate() {
    DispatchQueue.main.async { [weak self] in self?.updatePresentation() }
  }

  private func updatePresentation() {
    guard open, trigger.window != nil else {
      close(animated: animatePresentation)
      return
    }
    if presentation?.ending == true { return }
    if let wheel {
      let sameChoices = renderedChoices.elementsEqual(choices) { left, right in
        left.key == right.key && left.label == right.label && left.disabled == right.disabled
      }
      if !sameChoices || renderedSelection != selection { reset(wheel) }
      (presentation?.controller as? PickerPresentation)?.done.isEnabled = !disabled && wheel.selectedKey != nil
      return
    }
    guard let presenter = trigger.availablePresenter else { return }
    let wheel = SelectWheel()
    wheel.animated = animatePresentation
    wheel.view.accessibilityLabel = label
    self.wheel = wheel
    reset(wheel)
    let controller = PickerPresentation(
      content: wheel.view, title: label, doneLabel: doneLabel, cancelLabel: cancelLabel,
      onDone: { [weak self] in
        guard let self, !self.disabled, let key = self.wheel?.selectedKey else { return }
        try? self.onSelect?.callSync(key)
      },
      onCancel: { [weak self] in try? self?.onClose?.callSync() }
    )
    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    controller.done.isEnabled = !disabled && wheel.selectedKey != nil
    presentation = NativePresentation(controller)
    presenter.present(controller, animated: animatePresentation)
  }

  private func close(animated: Bool) {
    presentation?.dismiss(animated: animated) { [weak self] in
      guard let self else { return }
      self.presentation = nil
      self.wheel = nil
      if !self.open { self.trigger.restorePresentationFocus() }
      self.scheduleUpdate()
    }
  }

  func resetSelection() throws {
    if let wheel { reset(wheel) }
  }

  private func reset(_ wheel: SelectWheel) {
    renderedSelection = selection
    renderedChoices = choices
    wheel.reset(choices: choices, selected: selection)
  }
}
