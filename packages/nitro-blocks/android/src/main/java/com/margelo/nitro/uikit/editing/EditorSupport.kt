package com.margelo.nitro.uikit

import android.content.Context
import android.text.Editable
import android.text.InputFilter
import android.text.TextWatcher
import android.view.KeyEvent
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.LayoutNode
import kotlin.math.ceil

/** The Android editor behind the text hosts. JavaScript hears one edit once composition has settled. */
internal class KitEditText(context: Context) : EditText(context) {
  /** Reports a settled edit. Answers whether an owner heard it and will write back its value. */
  var edited: ((String) -> Boolean)? = null
  /** Runs on every text change, provisional text included, so a growing editor can remeasure. */
  var changed: (() -> Unit)? = null
  var codeEntry = false
  var selectionChanged: ((Int) -> Unit)? = null
  var focusChanged: ((Boolean) -> Unit)? = null
  /** Runs once per Return press. Answers whether the press was handled. */
  var submitted: (() -> Boolean)? = null
  var spokenHint: String? = null
  var spokenError: String? = null
    set(value) {
      if (field == value) return
      field = value
      // The node carries the error. JavaScript announces a new one once, on both platforms.
      if (isAttachedToWindow) sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
    }
  private var writing = false
  private var lastEdit = ""
  private var pendingValue: String? = null
  private var submitHandled = false

  init {
    minWidth = 0
    includeFontPadding = false
    background = null
    setPadding(0, 0, 0, 0)
    addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
      override fun afterTextChanged(text: Editable?) {
        changed?.invoke()
        textChanged()
      }
    })
    setOnFocusChangeListener { _, focused ->
      if (!focused) settle()
      focusChanged?.invoke(focused)
    }
    setOnEditorActionListener { _, _, event ->
      fun submit(): Boolean {
        textChanged()
        return submitted?.invoke() ?: false
      }
      when {
        event == null -> submit()
        event.action == KeyEvent.ACTION_UP -> submitHandled.also { submitHandled = false }
        event.action == KeyEvent.ACTION_DOWN -> {
          if (event.repeatCount == 0) submitHandled = submit()
          submitHandled
        }
        else -> false
      }
    }
  }

  internal fun composing() = BaseInputConnection.getComposingSpanStart(text) >= 0

  fun textChanged() {
    if (writing || composing()) return
    val value = text.toString()
    val pending = pendingValue
    pendingValue = null
    // An owner that hears this edit writes back the value it then holds. What it sent while the
    // text was still provisional is older than the edit, so it is only used when nothing changed.
    val heard = lastEdit != value && run {
      lastEdit = value
      edited?.invoke(value) ?: false
    }
    if (!heard && pending != null) write(pending)
  }

  /** Keeps provisional text as typed when focus leaves, and reports it before the focus change. */
  private fun settle() {
    if (composing()) BaseInputConnection.removeComposingSpans(text)
    textChanged()
  }

  fun limitInput(length: Double?) {
    val limit = length?.toInt()?.coerceAtLeast(0)
    filters = if (limit == null) emptyArray() else arrayOf(InputFilter { source, start, end, dest, first, last ->
      // The owner can supply existing data that exceeds a newly lowered limit.
      if (writing) null else InputFilter.LengthFilter(maxOf(limit, dest.length))
        .filter(source, start, end, dest, first, last)
    })
  }

  /** Writes the owner's value without reporting it back as an edit. Waits for composition to end. */
  fun write(value: String) {
    if (composing()) {
      pendingValue = value
      return
    }
    if (text.toString() == value) {
      pendingValue = null
      lastEdit = value
      return
    }
    pendingValue = null
    val start = selectionStart.coerceIn(0, value.length)
    val end = selectionEnd.coerceIn(0, value.length)
    writing = true
    try {
      setText(value)
      if (codeEntry) setSelection(value.length) else setSelection(start, end)
      lastEdit = value
    } finally {
      writing = false
    }
    if (codeEntry) selectionChanged?.invoke(value.length)
  }

  fun focusEditor(): Boolean {
    if (!isEnabled || !isAttachedToWindow || !requestFocus()) return false
    context.getSystemService(InputMethodManager::class.java)
      .showSoftInput(this, InputMethodManager.SHOW_IMPLICIT)
    return true
  }

  fun blurEditor(): Boolean {
    clearFocus()
    context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
    return !hasFocus()
  }

  override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? {
    val connection = super.onCreateInputConnection(outAttrs) ?: return null
    return object : InputConnectionWrapper(connection, false) {
      override fun finishComposingText(): Boolean {
        val finished = super.finishComposingText()
        textChanged()
        return finished
      }
    }
  }

  override fun onSelectionChanged(selStart: Int, selEnd: Int) {
    super.onSelectionChanged(selStart, selEnd)
    if (!writing && codeEntry && selStart >= 0) selectionChanged?.invoke(selStart)
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    val node = AccessibilityNodeInfoCompat.wrap(info)
    node.hintText = spokenHint ?: hint
    node.error = spokenError
    node.isContentInvalid = spokenError != null
  }
}

/**
 * Measures the content box in layout points. An unconstrained axis arrives as NaN, so it is
 * never rounded. `minimumHeight` keeps the 48 dp touch target.
 */
internal fun editorMeasure(editor: EditText, minimumHeight: Float): LayoutNode.Measure =
  LayoutNode.Measure { width, widthMode, height, heightMode ->
    val density = editor.resources.displayMetrics.density
    // The layout engine measures the content box. The view measures with its padding, so the
    // padding is added to each constraint and taken off the result. Measuring changes nothing.
    val horizontal = editor.paddingLeft + editor.paddingRight
    val vertical = editor.paddingTop + editor.paddingBottom
    fun spec(size: Float, mode: Int, padding: Int): Int {
      if (mode == 0 || !size.isFinite()) return View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
      val pixels = ceil(size.coerceAtLeast(0f) * density).toInt() + padding
      val constraint = if (mode == 1) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST
      return View.MeasureSpec.makeMeasureSpec(pixels, constraint)
    }
    editor.measure(spec(width, widthMode, horizontal), spec(height, heightMode, vertical))
    val measuredWidth = (editor.measuredWidth - horizontal).coerceAtLeast(0) / density
    val natural = maxOf((editor.measuredHeight - vertical).coerceAtLeast(0) / density, minimumHeight)
    val measuredHeight = when {
      heightMode == 1 && height.isFinite() -> height
      heightMode == 2 && height.isFinite() -> minOf(height, natural)
      else -> natural
    }
    (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
  }

/** True when the JavaScript callback is set and ran without throwing. */
internal inline fun delivered(call: () -> Unit?): Boolean = runCatching(call).getOrNull() != null

internal fun Double.rgbaToArgb(): Int {
  val rgba = toLong().toInt()
  return (rgba ushr 8) or (rgba shl 24)
}
