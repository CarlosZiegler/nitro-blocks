package com.margelo.nitro.uikit

import android.graphics.Color
import android.graphics.Typeface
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

/** The password editor: the shared editor with a password input type and credential autofill. */
class HybridNativeSecureEditor private constructor(
  private val editor: KitEditText,
  override val nativeState: ViewState,
) : HybridNativeSecureEditorSpec(), NativeView, ViewOperations by nativeState {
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
  override var passwordKind: String = "current-password"
    set(value) {
      field = value
      editor.setAutofillHints(if (value == "new-password") "newPassword" else View.AUTOFILL_HINT_PASSWORD)
    }
  /** Password rules shape the password iOS suggests. Android's autofill service has no counterpart. */
  override var passwordRules: String? = null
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
    editor.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
    // TYPE_TEXT_VARIATION_PASSWORD switches EditText to monospace; restore the default sans font.
    editor.typeface = Typeface.DEFAULT
    editor.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_YES
    editor.setAutofillHints(View.AUTOFILL_HINT_PASSWORD)
    editor.imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    editor.edited = { value -> !disabled && delivered { onEdit?.callSync(value) } }
    editor.focusChanged = { focused -> runCatching { onFocusChange?.callSync(focused) } }
    editor.submitted = { !disabled && delivered { onSubmit?.callSync() } }
  }

  override fun setValue(value: String) = editor.write(value)

  override fun focus(): Boolean = !disabled && editor.focusEditor()

  override fun blur(): Boolean = editor.blurEditor()

  companion object : HybridNativeSecureEditorSpec.Companion {
    override fun constructor(): HybridNativeSecureEditor {
      val editor = KitEditText(AndroidHost.context)
      return HybridNativeSecureEditor(editor, ViewState(editor, editorMeasure(editor, 48f)))
    }
  }
}
