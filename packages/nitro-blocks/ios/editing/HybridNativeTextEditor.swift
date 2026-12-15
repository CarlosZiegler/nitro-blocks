internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeTextEditor: HybridNativeTextEditorSpec {
  typealias AllowedChildrenType = Never

  let view = LineEditorField(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var presentation: String? {
    didSet {
      view.codeEntry = presentation == "code"
      view.tintColor = view.codeEntry ? .clear : nil
      if presentation == "search" {
        view.accessibilityTraits.insert(.searchField)
      } else {
        view.accessibilityTraits.remove(.searchField)
      }
    }
  }
  var onSelectionChange: (any Callback<Double, Void>)?
  var label = "" { didSet { view.accessibilityLabel = label } }
  var hint: String? { didSet { view.hint = hint } }
  var error: String? { didSet { view.error = error } }
  var placeholder: String? { didSet { view.placeholderText = placeholder } }
  var disabled = false {
    didSet {
      view.isEnabled = !disabled
      if disabled { view.resignFirstResponder() }
    }
  }
  var keyboard = "default" {
    didSet {
      view.keyboardType = switch keyboard {
      case "email": .emailAddress
      case "number": .numberPad
      case "decimal": .decimalPad
      case "phone": .phonePad
      case "url": .URL
      default: .default
      }
      view.reloadInputViews()
    }
  }
  var contentType: String? {
    didSet {
      view.textContentType = switch contentType {
      case "username": .username
      case "email": .emailAddress
      case "name": .name
      case "given-name": .givenName
      case "family-name": .familyName
      case "organization": .organizationName
      case "tel": .telephoneNumber
      case "street-address": .fullStreetAddress
      case "postal-code": .postalCode
      case "one-time-code": .oneTimeCode
      case "url": .URL
      default: nil
      }
    }
  }
  var autocapitalize = "sentences" {
    didSet {
      view.autocapitalizationType = switch autocapitalize {
      case "none": .none
      case "words": .words
      case "characters": .allCharacters
      default: .sentences
      }
    }
  }
  var autocorrect = true {
    didSet {
      view.autocorrectionType = autocorrect ? .default : .no
      view.spellCheckingType = autocorrect ? .default : .no
    }
  }
  var returnKey = "default" {
    didSet {
      view.returnKeyType = switch returnKey {
      case "done": .done
      case "next": .next
      case "go": .go
      case "search": .search
      case "send": .send
      default: .default
      }
    }
  }
  var maxLength: Double? { didSet { view.maxLength = maxLength.map { Int($0) } } }
  var textColor: Double? {
    didSet { view.textColor = textColor.map { UIColor(rgba: UInt32($0)) } ?? .label }
  }
  var placeholderColor: Double? {
    didSet { view.placeholderColor = placeholderColor.map { UIColor(rgba: UInt32($0)) } }
  }
  var fontSize: Double = 17 { didSet { updateFont() } }
  var fontAsset: String? { didSet { if oldValue != fontAsset { updateFont() } } }
  var fontWeight: String? { didSet { if oldValue != fontWeight { updateFont() } } }
  var onEdit: (any Callback<String, Void>)?
  var onSubmit: (any Callback<(), Void>)?
  var onFocusChange: (any Callback<Bool, Void>)?

  override init() throws {
    try super.init()
    view.edited = { [weak self] text in
      guard let self, !self.disabled, let onEdit = self.onEdit else { return false }
      return self.report { try onEdit.callSync(text) }
    }
    view.submitted = { [weak self] in
      guard let self, !self.disabled else { return }
      self.report { try self.onSubmit?.callSync() }
    }
    view.selectionChanged = { [weak self] start in
      guard let self, self.presentation == "code" else { return }
      self.report { try self.onSelectionChange?.callSync(Double(start)) }
    }
    view.focusChanged = { [weak self] focused in
      guard let self else { return }
      self.report { try self.onFocusChange?.callSync(focused) }
    }
    view.resized = { [weak self] in self?.updateFont() }
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let editor = Unmanaged<LineEditorField>.fromOpaque(pointer).takeUnretainedValue()
      return editor.measure(width: width, widthMode: widthMode, height: height, heightMode: heightMode)
    }
    updateFont()
  }

  func setFrame(frame: Frame) throws {
    let insets = NLGetInsets(layoutNode.ref)
    view.insets = UIEdgeInsets(top: CGFloat(insets.top), left: CGFloat(insets.left),
                               bottom: CGFloat(insets.bottom), right: CGFloat(insets.right))
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
  }

  func setValue(value: String) throws {
    view.write(value)
  }

  func focus() throws -> Bool {
    !disabled && view.window != nil && view.becomeFirstResponder()
  }

  func blur() throws -> Bool {
    view.resignFirstResponder()
    return !view.isFirstResponder
  }

  private func updateFont() {
    view.setFont(size: fontSize, asset: fontAsset, weight: fontWeight)
    NLMarkDirty(layoutNode.ref)
  }

  @discardableResult
  private func report(_ call: () throws -> Void) -> Bool {
    do {
      try call()
      return true
    } catch {
      UIErrorHandler.report(error)
      return false
    }
  }
}
