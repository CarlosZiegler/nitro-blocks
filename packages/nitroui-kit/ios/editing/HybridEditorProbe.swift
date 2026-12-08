internal import NitroModules
internal import UIKit

/// What the probe needs from an editor beyond `UITextInput`.
protocol ProbedEditor: UIView, UITextInput {
  var placeholderFont: UIFont? { get }
  var textFont: UIFont? { get }
  /// The notification the keyboard sends after it changed the text.
  func keyboardChangedText()
}

extension LineEditorField: ProbedEditor {
  var placeholderFont: UIFont? { font }
  var textFont: UIFont? { font }
  func keyboardChangedText() { sendActions(for: .editingChanged) }
}

extension AreaEditorView: ProbedEditor {
  var placeholderFont: UIFont? { placeholderLabel.font }
  var textFont: UIFont? { font }
  func keyboardChangedText() { textViewDidChange(self) }
}

/// Test support: drives the focused editor as an input method does. Debug builds only.
final class HybridEditorProbe: HybridEditorProbeSpec {
  private weak var last: (any ProbedEditor)?

  func type(text: String) throws -> Bool {
    guard let editor = focused(), !isSecure(editor) else { return false }
    editor.insertText(text)
    editor.keyboardChangedText()
    return true
  }

  func compose(text: String) throws -> Bool {
    guard let editor = focused(), !isSecure(editor) else { return false }
    editor.setMarkedText(text, selectedRange: NSRange(location: (text as NSString).length, length: 0))
    editor.keyboardChangedText()
    return editor.markedTextRange != nil
  }

  func commit() throws -> Bool {
    guard let editor = focused(), !isSecure(editor), editor.markedTextRange != nil else { return false }
    editor.unmarkText()
    return true
  }

  func pressReturn(hardware: Bool) throws -> Bool {
    guard let editor = focused() as? LineEditorField, !editor.isSecureTextEntry else { return false }
    _ = editor.textFieldShouldReturn(editor)
    return true
  }

  func setTextSize(label: String, category: String) throws -> Bool {
    guard let editor = find(where: { $0.accessibilityLabel == label }), #available(iOS 17.0, *) else { return false }
    editor.traitOverrides.preferredContentSizeCategory = UIContentSizeCategory(rawValue: category)
    return true
  }

  func readSemantics(label: String, activate: Bool) throws -> FieldSemanticsReading? {
    guard let view = findView(where: {
      $0 is SemanticsControl && $0.isAccessibilityElement && $0.accessibilityLabel == label
    }) else { return nil }
    return FieldSemanticsReading(
      hint: view.accessibilityHint ?? "",
      button: view.accessibilityTraits.contains(.button),
      disabled: view.accessibilityTraits.contains(.notEnabled),
      activated: activate && view.accessibilityActivate()
    )
  }

  func readGlass(label: String) throws -> FieldGlassReading? {
    guard #available(iOS 26.0, *),
          let editor = findView(where: { $0 is LineEditorField && $0.accessibilityLabel == label }),
          let surface = editor.superview?.subviews.compactMap({ $0 as? UIVisualEffectView }).first,
          let effect = surface.effect as? UIGlassEffect else { return nil }
    return FieldGlassReading(interactive: effect.isInteractive, hitTesting: surface.isUserInteractionEnabled)
  }

  func read() throws -> EditorReading {
    guard let editor = focused() ?? last else {
      return EditorReading(found: false, text: "", caret: 0, composing: false, hint: "",
                           fontSize: 0, placeholderFontSize: 0, height: 0,
                           searchReturnKey: false, oneTimeCodeAutofill: false, numberPad: false)
    }
    var text = ""
    var caret = 0
    var composing = false
    if !isSecure(editor) {
      let start = editor.beginningOfDocument
      let whole = editor.textRange(from: start, to: editor.endOfDocument)
      text = whole.flatMap { editor.text(in: $0) } ?? ""
      caret = editor.selectedTextRange.map { editor.offset(from: start, to: $0.start) } ?? 0
      composing = editor.markedTextRange != nil
    }
    let lineEditor = editor as? UITextField
    return EditorReading(
      found: true,
      text: text,
      caret: Double(caret),
      composing: composing,
      hint: editor.accessibilityHint ?? "",
      fontSize: Double(editor.textFont?.pointSize ?? 0),
      placeholderFontSize: Double(editor.placeholderFont?.pointSize ?? 0),
      height: Double(editor.bounds.height),
      searchReturnKey: lineEditor?.returnKeyType == .search,
      oneTimeCodeAutofill: lineEditor?.textContentType == .oneTimeCode,
      numberPad: lineEditor?.keyboardType == .numberPad
    )
  }

  func showKeyboard(height: Double) throws -> Bool {
    guard let editor = focused(), let screen = editor.window?.screen else { return false }
    let bounds = screen.bounds
    let frame = CGRect(x: 0, y: bounds.maxY - height, width: bounds.width, height: height)
    NotificationCenter.default.post(
      name: UIResponder.keyboardDidShowNotification, object: nil,
      userInfo: [UIResponder.keyboardFrameEndUserInfoKey: NSValue(cgRect: frame)]
    )
    return true
  }

  func keyboardClearance(height: Double) throws -> Double {
    guard let editor = focused(), let window = editor.window else { return -.infinity }
    let keyboardTop = window.screen.coordinateSpace.convert(
      CGPoint(x: 0, y: window.screen.bounds.maxY - height), to: window
    ).y
    return Double(keyboardTop - editor.convert(editor.bounds, to: window).maxY)
  }

  private func isSecure(_ editor: any ProbedEditor) -> Bool {
    (editor as? UITextField)?.isSecureTextEntry == true
  }

  private func focused() -> (any ProbedEditor)? {
    find(where: { $0.isFirstResponder })
  }

  private func find(where matches: (UIView) -> Bool) -> (any ProbedEditor)? {
    let editor = findView(where: { $0 is any ProbedEditor && matches($0) }) as? any ProbedEditor
    if let editor { last = editor }
    return editor
  }

  private func findView(where matches: (UIView) -> Bool) -> UIView? {
    #if DEBUG
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    for window in windows {
      if let view = Self.firstView(in: window, where: matches) { return view }
    }
    #endif
    return nil
  }

  private static func firstView(in view: UIView, where matches: (UIView) -> Bool) -> UIView? {
    if matches(view) { return view }
    for child in view.subviews {
      if let found = firstView(in: child, where: matches) { return found }
    }
    return nil
  }
}
