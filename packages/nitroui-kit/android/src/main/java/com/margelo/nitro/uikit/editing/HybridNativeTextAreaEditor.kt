package com.margelo.nitro.uikit

import android.graphics.Color
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeTextAreaEditor private constructor(
  private val editor: KitEditText,
  override val nativeState: ViewState,
) : HybridNativeTextAreaEditorSpec(), NativeView, ViewOperations by nativeState {
  override var label: String = ""
    set(value) { field = value; editor.contentDescription = value }
  override var hint: String? = null
    set(value) { field = value; editor.spokenHint = value }
  override var error: String? = null
    set(value) { field = value; editor.spokenError = value }
  override var placeholder: String? = null
    set(value) { field = value; editor.hint = value; nativeState.layoutNode.markDirty() }
  override var disabled: Boolean = false
    set(value) {
      field = value
      editor.isEnabled = !value
      if (value) editor.clearFocus()
    }
  override var autocapitalize: String = "sentences"
    set(value) { field = value; updateInputType() }
  override var autocorrect: Boolean = true
    set(value) { field = value; updateInputType() }
  override var maxLength: Double? = null
    set(value) { field = value; editor.limitInput(value) }
  override var minRows: Double = 3.0
    set(value) { field = value; updateRows() }
  override var maxRows: Double = 3.0
    set(value) { field = value; updateRows() }
  override var textColor: Double? = null
    set(value) { field = value; editor.setTextColor(value?.rgbaToArgb() ?: Color.BLACK) }
  override var placeholderColor: Double? = null
    set(value) { field = value; editor.setHintTextColor(value?.rgbaToArgb() ?: Color.GRAY) }
  override var fontSize: Double = 17.0
    set(value) {
      field = value
      editor.textSize = value.toFloat()
      updateLineHeight()
    }
  override var lineHeight: Double? = null
    set(value) { field = value; updateLineHeight() }
  override var fontAsset: String? = null
    set(value) { field = value; updateTypeface() }
  override var fontWeight: String? = null
    set(value) { field = value; updateTypeface() }

  private fun updateTypeface() {
    editor.typeface = themeTypeface(editor.context, fontAsset, fontWeight)
    updateLineHeight()
  }

  private fun updateLineHeight() {
    val extra = lineHeight?.let {
      val pixels = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, it.toFloat(), editor.resources.displayMetrics)
      val metrics = editor.paint.fontMetrics
      (pixels - (metrics.descent - metrics.ascent)).coerceAtLeast(0f)
    } ?: 0f
    editor.setLineSpacing(extra, 1f)
    nativeState.layoutNode.markDirty()
  }

  override var onEdit: Callback<(String) -> Unit>? = null
  override var onLayoutInvalidated: Callback<() -> Unit>? = null
  override var onFocusChange: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    editor.setSingleLine(false)
    editor.gravity = Gravity.TOP or Gravity.START
    editor.isVerticalScrollBarEnabled = true
    updateInputType()
    updateRows()
    // The editor grows with its text, provisional text included, so every change can resize it.
    editor.changed = {
      nativeState.layoutNode.markDirty()
      runCatching { onLayoutInvalidated?.callSync() }
    }
    editor.edited = { value -> !disabled && delivered { onEdit?.callSync(value) } }
    editor.focusChanged = { focused -> runCatching { onFocusChange?.callSync(focused) } }
  }

  private fun updateRows() {
    val lowest = minRows.toInt().coerceAtLeast(1)
    editor.minLines = lowest
    editor.maxLines = if (maxRows > 0) maxRows.toInt().coerceAtLeast(lowest) else Int.MAX_VALUE
    nativeState.layoutNode.markDirty()
  }

  private fun updateInputType() {
    val capitals = when (autocapitalize) {
      "words" -> InputType.TYPE_TEXT_FLAG_CAP_WORDS
      "characters" -> InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
      "sentences" -> InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
      else -> 0
    }
    val correction =
      if (autocorrect) InputType.TYPE_TEXT_FLAG_AUTO_CORRECT else InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
    val start = editor.selectionStart
    val end = editor.selectionEnd
    editor.inputType =
      InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or capitals or correction
    // Setting the input type resets the line limits and the caret.
    editor.setSingleLine(false)
    if (fontAsset != null || fontWeight != null) updateTypeface()
    updateRows()
    if (start >= 0 && end >= 0) editor.setSelection(start, end)
  }

  override fun setValue(value: String) {
    editor.write(value)
    nativeState.layoutNode.markDirty()
  }

  override fun focus(): Boolean = !disabled && editor.focusEditor()

  override fun blur(): Boolean = editor.blurEditor()

  companion object : HybridNativeTextAreaEditorSpec.Companion {
    override fun constructor(): HybridNativeTextAreaEditor {
      val editor = KitEditText(AndroidHost.context)
      return HybridNativeTextAreaEditor(editor, ViewState(editor, editorMeasure(editor, 48f)))
    }
  }
}
