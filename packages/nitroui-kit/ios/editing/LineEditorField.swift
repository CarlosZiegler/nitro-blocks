internal import NitroLayout
internal import NitroUIRenderer
internal import UIKit

/// The single-line UIKit editor. JavaScript hears one edit once composition has settled.
final class LineEditorField: UITextField, UITextFieldDelegate {
  /// Reports a settled edit. Answers whether an owner heard it and will write back its value.
  var edited: ((String) -> Bool)?
  var submitted: (() -> Void)?
  var focusChanged: ((Bool) -> Void)?
  var codeEntry = false
  var selectionChanged: ((Int) -> Void)?
  var resized: (() -> Void)?
  var insets = UIEdgeInsets.zero
  var maxLength: Int?
  /// UIKit has no error slot on an editor. The error leads the hint, so it is heard with the field.
  var error: String? { didSet { updateHint() } }
  var hint: String? { didSet { updateHint() } }
  var placeholderText: String? { didSet { updatePlaceholder() } }
  var placeholderColor: UIColor? { didSet { updatePlaceholder() } }
  private var lastEdit = ""
  private var pendingValue: String?
  private var writing = false
  private lazy var keyboardReveal = KeyboardReveal(editor: self)

  override init(frame: CGRect) {
    super.init(frame: frame)
    delegate = self
    adjustsFontForContentSizeCategory = true
    addAction(UIAction { [weak self] _ in self?.textChanged() }, for: .editingChanged)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("LineEditorField is created in code.")
  }

  /// Writes the owner's value without reporting it back as an edit. Waits for composition to end.
  func write(_ value: String) {
    guard markedTextRange == nil else {
      pendingValue = value
      return
    }
    pendingValue = nil
    guard (text ?? "") != value else {
      lastEdit = value
      return
    }
    let selection = codeEntry ? nil : selectedTextRange.map {
      (offset(from: beginningOfDocument, to: $0.start), offset(from: beginningOfDocument, to: $0.end))
    }
    writing = true
    text = value
    lastEdit = value
    let length = (value as NSString).length
    if codeEntry {
      selectedTextRange = textRange(from: endOfDocument, to: endOfDocument)
    } else if let (start, end) = selection,
       let from = position(from: beginningOfDocument, offset: min(start, length)),
       let to = position(from: beginningOfDocument, offset: min(end, length)) {
      selectedTextRange = textRange(from: from, to: to)
    }
    writing = false
    if codeEntry { selectionChanged?(length) }
  }

  func setFont(size: Double, asset: String?, weight: String?) {
    font = ThemeFont.scaled(size: size, asset: asset, weight: weight, traits: traitCollection)
  }

  /// Height of one line plus the breathing room UIKit gives a text field. Width follows the content.
  func measure(width: Float, widthMode: NLConstraintMode, height: Float, heightMode: NLConstraintMode) -> NLSize {
    let line = Float(ceil(font?.lineHeight ?? 20)) + 6
    let content = Float(ceil(sizeThatFits(CGSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat(line))).width))
    let fittingWidth = widthMode == NLMeasureExactly && width.isFinite ? width
      : widthMode == NLMeasureAtMost && width.isFinite ? min(width, content) : content
    let fittingHeight = heightMode == NLMeasureExactly && height.isFinite ? height
      : heightMode == NLMeasureAtMost && height.isFinite ? min(height, line) : line
    return NLSize(width: fittingWidth, height: fittingHeight)
  }

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    textChanged()
    submitted?()
    return false
  }

  func textFieldDidBeginEditing(_ textField: UITextField) {
    if codeEntry { selectedTextRange = textRange(from: endOfDocument, to: endOfDocument) }
    keyboardReveal.began()
    focusChanged?(true)
  }

  func textFieldDidChangeSelection(_ textField: UITextField) {
    guard !writing, codeEntry, let selection = selectedTextRange else { return }
    selectionChanged?(offset(from: beginningOfDocument, to: selection.start))
  }

  func textFieldDidEndEditing(_ textField: UITextField) {
    // Provisional text stays as typed when focus leaves, and is reported before the focus change.
    if markedTextRange != nil { unmarkText() }
    textChanged()
    keyboardReveal.ended()
    focusChanged?(false)
  }

  func textField(_ textField: UITextField, shouldChangeCharactersIn range: NSRange,
                 replacementString string: String) -> Bool {
    guard let limit, markedTextRange == nil else { return true }
    let kept = ((text ?? "") as NSString).length - range.length
    if kept + (string as NSString).length <= limit { return true }
    // A paste that overflows keeps the part that fits.
    let fitting = clipped(string, to: limit - kept)
    if !fitting.isEmpty,
       let start = position(from: beginningOfDocument, offset: range.location),
       let end = position(from: start, offset: range.length),
       let target = textRange(from: start, to: end) {
      replace(target, withText: fitting)
      textChanged()
    }
    return false
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if previousTraitCollection?.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory {
      resized?()
    }
  }

  override func textRect(forBounds bounds: CGRect) -> CGRect {
    super.textRect(forBounds: bounds.inset(by: insets))
  }

  override func editingRect(forBounds bounds: CGRect) -> CGRect {
    super.editingRect(forBounds: bounds.inset(by: insets))
  }

  private func textChanged() {
    guard markedTextRange == nil else { return }
    if let limit, let composed = text, (composed as NSString).length > limit {
      text = clipped(composed, to: limit)
    }
    let current = text ?? ""
    let pending = pendingValue
    pendingValue = nil
    var heard = false
    if current != lastEdit {
      lastEdit = current
      heard = edited?(current) ?? false
    }
    // An owner that heard the edit writes back the value it then holds. What it sent while the
    // text was still provisional is older than the edit, so it only applies when nothing changed.
    if !heard, let pending { write(pending) }
  }

  /// Text may not grow past the limit. A value that is already longer can still be edited.
  private var limit: Int? {
    maxLength.map { max($0, (lastEdit as NSString).length) }
  }

  private func updateHint() {
    let spoken = [error, hint].compactMap { $0 }.filter { !$0.isEmpty }
    accessibilityHint = spoken.isEmpty ? nil : spoken.joined(separator: " ")
  }

  private func updatePlaceholder() {
    attributedPlaceholder = placeholderText.map {
      NSAttributedString(string: $0, attributes: [
        .foregroundColor: placeholderColor ?? UIColor.placeholderText,
      ])
    }
  }
}

/// Cuts at a character boundary so a limit never splits an emoji or a combined character.
func clipped(_ text: String, to limit: Int) -> String {
  let units = text as NSString
  guard limit > 0 else { return "" }
  guard units.length > limit else { return text }
  return units.substring(to: units.rangeOfComposedCharacterSequence(at: limit).location)
}
