package com.margelo.nitro.uikit

import android.graphics.Color
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.inputmethod.EditorInfo
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeTextEditor private constructor(
  private val editor: KitEditText,
  override val nativeState: ViewState,
) : HybridNativeTextEditorSpec(), NativeView, ViewOperations by nativeState {
  override var presentation: String? = null
    set(value) {
      field = value
      editor.codeEntry = value == "code"
      editor.isCursorVisible = !editor.codeEntry
    }
  override var onSelectionChange: Callback<(Double) -> Unit>? = null
  override var label: String = ""
    set(value) { field = value; editor.contentDescription = value }
  override var hint: String? = null
    set(value) { field = value; editor.spokenHint = value }
  override var error: String? = null
    set(value) { field = value; editor.spokenError = value }
  override var placeholder: String? = null
    set(value) { field = value; editor.hint = value }
  override var disabled: Boolean = false
    set(value) {
      field = value
      editor.isEnabled = !value
      if (value) editor.clearFocus()
    }
  override var keyboard: String = "default"
    set(value) { field = value; updateInputType() }
  override var contentType: String? = null
    set(value) {
      field = value
      val autofill = when (value) {
        "username" -> View.AUTOFILL_HINT_USERNAME
        "email" -> View.AUTOFILL_HINT_EMAIL_ADDRESS
        "name" -> View.AUTOFILL_HINT_NAME
        "given-name" -> "personGivenName"
        "family-name" -> "personFamilyName"
        "tel" -> View.AUTOFILL_HINT_PHONE
        "street-address" -> View.AUTOFILL_HINT_POSTAL_ADDRESS
        "postal-code" -> View.AUTOFILL_HINT_POSTAL_CODE
        "one-time-code" -> "smsOTPCode"
        else -> null
      }
      if (autofill == null) {
        editor.setAutofillHints(*emptyArray<String>())
        editor.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_AUTO
      } else {
        editor.setAutofillHints(autofill)
        editor.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_YES
      }
    }
  override var autocapitalize: String = "sentences"
    set(value) { field = value; updateInputType() }
  override var autocorrect: Boolean = true
    set(value) { field = value; updateInputType() }
  override var returnKey: String = "default"
    set(value) {
      field = value
      editor.imeOptions = when (value) {
        "done" -> EditorInfo.IME_ACTION_DONE
        "next" -> EditorInfo.IME_ACTION_NEXT
        "go" -> EditorInfo.IME_ACTION_GO
        "search" -> EditorInfo.IME_ACTION_SEARCH
        "send" -> EditorInfo.IME_ACTION_SEND
        else -> EditorInfo.IME_ACTION_UNSPECIFIED
      }
    }
  override var maxLength: Double? = null
    set(value) { field = value; editor.limitInput(value) }
  override var textColor: Double? = null
    set(value) { field = value; editor.setTextColor(value?.rgbaToArgb() ?: Color.BLACK) }
  override var placeholderColor: Double? = null
    set(value) { field = value; editor.setHintTextColor(value?.rgbaToArgb() ?: Color.GRAY) }
  override var fontSize: Double = 17.0
    set(value) {
      field = value
      editor.textSize = value.toFloat()
      nativeState.layoutNode.markDirty()
    }
  override var fontAsset: String? = null
    set(value) { field = value; updateTypeface() }
  override var fontWeight: String? = null
    set(value) { field = value; updateTypeface() }

  private fun updateTypeface() {
    editor.typeface = themeTypeface(editor.context, fontAsset, fontWeight)
    nativeState.layoutNode.markDirty()
  }

  override var onEdit: Callback<(String) -> Unit>? = null
  override var onSubmit: Callback<() -> Unit>? = null
  override var onFocusChange: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    editor.setSingleLine(true)
    editor.gravity = Gravity.CENTER_VERTICAL or Gravity.START
    updateInputType()
    editor.edited = { value -> !disabled && delivered { onEdit?.callSync(value) } }
    editor.selectionChanged = { start -> runCatching { onSelectionChange?.callSync(start.toDouble()) } }
    editor.focusChanged = { focused ->
      if (focused && editor.codeEntry) editor.setSelection(editor.length())
      runCatching { onFocusChange?.callSync(focused) }
    }
    editor.submitted = { !disabled && delivered { onSubmit?.callSync() } }
  }

  private fun updateInputType() {
    val text = InputType.TYPE_CLASS_TEXT
    val type = when (keyboard) {
      "email" -> text or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
      "url" -> text or InputType.TYPE_TEXT_VARIATION_URI
      "number" -> InputType.TYPE_CLASS_NUMBER
      "decimal" -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
      "phone" -> InputType.TYPE_CLASS_PHONE
      else -> text
    }
    val prose = type == text
    val capitals = when (autocapitalize) {
      "words" -> InputType.TYPE_TEXT_FLAG_CAP_WORDS
      "characters" -> InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
      "sentences" -> InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
      else -> 0
    }
    val correction =
      if (autocorrect) InputType.TYPE_TEXT_FLAG_AUTO_CORRECT else InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
    // Capitalization and correction only apply to plain text. Changing the type keeps the caret.
    val start = editor.selectionStart
    val end = editor.selectionEnd
    editor.inputType = if (prose) type or capitals or correction else type
    if (fontAsset != null || fontWeight != null) updateTypeface()
    if (start >= 0 && end >= 0) editor.setSelection(start, end)
  }

  override fun setValue(value: String) = editor.write(value)

  override fun focus(): Boolean = !disabled && editor.focusEditor()

  override fun blur(): Boolean = editor.blurEditor()

  companion object : HybridNativeTextEditorSpec.Companion {
    override fun constructor(): HybridNativeTextEditor {
      val editor = KitEditText(AndroidHost.context)
      return HybridNativeTextEditor(editor, ViewState(editor, editorMeasure(editor, 48f)))
    }
  }
}
