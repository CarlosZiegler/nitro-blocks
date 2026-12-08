internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The multiline UIKit editor. It grows between its row limits and scrolls beyond them.
final class AreaEditorView: UITextView, UITextViewDelegate {
  /// Reports a settled edit. Answers whether an owner heard it and will write back its value.
  var edited: ((String) -> Bool)?
  var focusChanged: ((Bool) -> Void)?
  var resized: (() -> Void)?
  var maxLength: Int?
  var minRows = 3
  var maxRows = 3
  /// UIKit has no error slot on an editor. The error leads the hint, so it is heard with the field.
  var error: String? { didSet { updateHint() } }
  var hint: String? { didSet { updateHint() } }
  let placeholderLabel = UILabel()
  var placeholder: String? { didSet { updatePlaceholder() } }
  private var lastEdit = ""
  private var pendingValue: String?
  private var fontSize: Double = 17
  private var fontAsset: String?
  private var fontWeight: String?
  private var requestedLineHeight: Double?
  private var effectiveLineHeight: CGFloat?
  private var needsParagraphUpdate = false
  private lazy var keyboardReveal = KeyboardReveal(editor: self)

  init() {
    super.init(frame: .zero, textContainer: nil)
    delegate = self
    backgroundColor = .clear
    textContainerInset = .zero
    textContainer.lineFragmentPadding = 0
    adjustsFontForContentSizeCategory = true
    alwaysBounceVertical = false
    placeholderLabel.numberOfLines = 0
    placeholderLabel.adjustsFontForContentSizeCategory = true
    placeholderLabel.textColor = .placeholderText
    placeholderLabel.isUserInteractionEnabled = false
    placeholderLabel.isAccessibilityElement = false
    addSubview(placeholderLabel)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("AreaEditorView is created in code.")
  }

  /// An empty area speaks its placeholder, as a single-line UIKit editor does.
  override var accessibilityValue: String? {
    get { hasText ? text : placeholderLabel.text }
    set { super.accessibilityValue = newValue }
  }

  private func updateHint() {
    let spoken = [error, hint].compactMap { $0 }.filter { !$0.isEmpty }
    accessibilityHint = spoken.isEmpty ? nil : spoken.joined(separator: " ")
  }

  /// Writes the owner's value without reporting it back as an edit. Waits for composition to end.
  func write(_ value: String) {
    guard markedTextRange == nil else {
      pendingValue = value
      return
    }
    pendingValue = nil
    guard text != value else {
      lastEdit = value
      return
    }
    let selection = selectedRange
    text = value
    lastEdit = value
    let length = (value as NSString).length
    let start = min(selection.location, length)
    selectedRange = NSRange(location: start, length: min(selection.length, length - start))
    applyParagraphStyle()
    contentChanged()
  }

  func setFont(size: Double, asset: String?, weight: String?, lineHeight: Double?) {
    fontSize = size
    fontAsset = asset
    fontWeight = weight
    requestedLineHeight = lineHeight
    font = ThemeFont.scaled(size: size, asset: asset, weight: weight, traits: traitCollection)
    placeholderLabel.font = font
    let scaled = lineHeight.map {
      UIFontMetrics(forTextStyle: .body).scaledValue(for: $0, compatibleWith: traitCollection)
    }
    if effectiveLineHeight != scaled {
      effectiveLineHeight = scaled
      applyParagraphStyle()
      updatePlaceholder()
    }
    setNeedsLayout()
  }

  private func applyParagraphStyle() {
    guard markedTextRange == nil else {
      needsParagraphUpdate = true
      return
    }
    needsParagraphUpdate = false
    let style = paragraphStyle()
    var attributes = typingAttributes
    attributes[.paragraphStyle] = style
    typingAttributes = attributes
    if textStorage.length > 0 {
      let range = NSRange(location: 0, length: textStorage.length)
      if let style {
        textStorage.addAttribute(.paragraphStyle, value: style, range: range)
      } else {
        textStorage.removeAttribute(.paragraphStyle, range: range)
      }
    }
  }

  private func paragraphStyle() -> NSParagraphStyle? {
    guard let effectiveLineHeight else { return nil }
    let style = NSMutableParagraphStyle()
    style.minimumLineHeight = effectiveLineHeight
    return style
  }

  private func updatePlaceholder() {
    if let placeholder, let style = paragraphStyle() {
      placeholderLabel.attributedText = NSAttributedString(string: placeholder, attributes: [.paragraphStyle: style])
    } else {
      placeholderLabel.text = placeholder
    }
  }

  /// The content box: as wide as offered, as tall as the text between the row limits.
  func measure(width: Float, widthMode: NLConstraintMode, height: Float, heightMode: NLConstraintMode) -> NLSize {
    let insets = textContainerInset
    let horizontal = insets.left + insets.right
    let vertical = insets.top + insets.bottom
    let bounded = widthMode != NLMeasureUndefined && width.isFinite
    let offered = bounded ? CGFloat(width) + horizontal : CGFloat.greatestFiniteMagnitude
    let fitting = sizeThatFits(CGSize(width: offered, height: .greatestFiniteMagnitude))
    let line = max(font?.lineHeight ?? 20, effectiveLineHeight ?? 0)
    let lowest = ceil(line * CGFloat(max(minRows, 1)))
    let highest = maxRows > 0 ? max(lowest, ceil(line * CGFloat(maxRows))) : CGFloat.greatestFiniteMagnitude
    var content = fitting.height - vertical
    if !hasText {
      let room = CGSize(width: offered - horizontal, height: .greatestFiniteMagnitude)
      content = max(content, placeholderLabel.sizeThatFits(room).height)
    }
    let natural = Float(min(max(ceil(content), lowest), highest))
    let naturalWidth = Float(max(ceil(fitting.width - horizontal), 120))
    let measuredWidth = !bounded ? naturalWidth
      : widthMode == NLMeasureExactly ? width : min(width, naturalWidth)
    let measuredHeight = heightMode == NLMeasureExactly && height.isFinite ? height
      : heightMode == NLMeasureAtMost && height.isFinite ? min(height, natural) : natural
    return NLSize(width: measuredWidth, height: measuredHeight)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let insets = textContainerInset
    let width = max(bounds.width - insets.left - insets.right, 0)
    let size = placeholderLabel.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
    placeholderLabel.frame = CGRect(x: insets.left, y: insets.top, width: width, height: size.height)
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if previousTraitCollection?.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory {
      // The placeholder is a separate label, so it takes the newly scaled font with the text.
      setFont(size: fontSize, asset: fontAsset, weight: fontWeight, lineHeight: requestedLineHeight)
      resized?()
    }
  }

  func textViewDidChange(_ textView: UITextView) {
    if needsParagraphUpdate && markedTextRange == nil { applyParagraphStyle() }
    contentChanged()
    guard markedTextRange == nil else { return }
    if let limit, (text as NSString).length > limit {
      text = clipped(text, to: limit)
      contentChanged()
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

  func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText replacement: String) -> Bool {
    guard let limit, markedTextRange == nil else { return true }
    let kept = (text as NSString).length - range.length
    if kept + (replacement as NSString).length <= limit { return true }
    // A paste that overflows keeps the part that fits.
    let fitting = clipped(replacement, to: limit - kept)
    if !fitting.isEmpty,
       let start = position(from: beginningOfDocument, offset: range.location),
       let end = position(from: start, offset: range.length),
       let target = textRange(from: start, to: end) {
      replace(target, withText: fitting)
      textViewDidChange(self)
    }
    return false
  }

  func textViewDidBeginEditing(_ textView: UITextView) {
    keyboardReveal.began()
    focusChanged?(true)
  }

  func textViewDidEndEditing(_ textView: UITextView) {
    // Provisional text stays as typed when focus leaves, and is reported before the focus change.
    if markedTextRange != nil { unmarkText() }
    textViewDidChange(self)
    keyboardReveal.ended()
    focusChanged?(false)
  }

  private func contentChanged() {
    placeholderLabel.isHidden = hasText
    resized?()
  }
}

final class HybridNativeTextAreaEditor: HybridNativeTextAreaEditorSpec {
  typealias AllowedChildrenType = Never

  let view = AreaEditorView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var label = "" { didSet { view.accessibilityLabel = label } }
  var hint: String? { didSet { view.hint = hint } }
  var error: String? { didSet { view.error = error } }
  var placeholder: String? {
    didSet {
      view.placeholder = placeholder
      view.setNeedsLayout()
      NLMarkDirty(layoutNode.ref)
    }
  }
  var disabled = false {
    didSet {
      view.isEditable = !disabled
      view.isSelectable = !disabled
      if disabled {
        view.accessibilityTraits.insert(.notEnabled)
      } else {
        view.accessibilityTraits.remove(.notEnabled)
      }
      if disabled { view.resignFirstResponder() }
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
  var maxLength: Double? { didSet { view.maxLength = maxLength.map { Int($0) } } }
  var minRows: Double = 3 {
    didSet {
      view.minRows = Int(minRows)
      NLMarkDirty(layoutNode.ref)
    }
  }
  var maxRows: Double = 3 {
    didSet {
      view.maxRows = Int(maxRows)
      NLMarkDirty(layoutNode.ref)
    }
  }
  var textColor: Double? {
    didSet { view.textColor = textColor.map { UIColor(rgba: UInt32($0)) } ?? .label }
  }
  var placeholderColor: Double? {
    didSet {
      view.placeholderLabel.textColor = placeholderColor.map { UIColor(rgba: UInt32($0)) } ?? .placeholderText
    }
  }
  var fontSize: Double = 17 { didSet { updateFont() } }
  var lineHeight: Double? { didSet { if oldValue != lineHeight { updateFont() } } }
  var fontAsset: String? { didSet { if oldValue != fontAsset { updateFont() } } }
  var fontWeight: String? { didSet { if oldValue != fontWeight { updateFont() } } }
  var onEdit: (any Callback<String, Void>)?
  var onLayoutInvalidated: (any Callback<Void, Void>)?
  var onFocusChange: (any Callback<Bool, Void>)?

  override init() throws {
    try super.init()
    view.edited = { [weak self] text in
      guard let self, !self.disabled, let onEdit = self.onEdit else { return false }
      return self.report { try onEdit.callSync(text) }
    }
    view.focusChanged = { [weak self] focused in
      guard let self else { return }
      self.report { try self.onFocusChange?.callSync(focused) }
    }
    view.resized = { [weak self] in
      guard let self else { return }
      NLMarkDirty(self.layoutNode.ref)
      self.report { try self.onLayoutInvalidated?.callSync() }
    }
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let editor = Unmanaged<AreaEditorView>.fromOpaque(pointer).takeUnretainedValue()
      return editor.measure(width: width, widthMode: widthMode, height: height, heightMode: heightMode)
    }
    updateFont()
  }

  func setFrame(frame: Frame) throws {
    let insets = NLGetInsets(layoutNode.ref)
    view.textContainerInset = UIEdgeInsets(top: CGFloat(insets.top), left: CGFloat(insets.left),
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
    view.setFont(size: fontSize, asset: fontAsset, weight: fontWeight, lineHeight: lineHeight)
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
