package com.margelo.nitro.uikit

import android.content.pm.ApplicationInfo
import android.text.InputType
import android.text.method.PasswordTransformationMethod
import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.AndroidHost
import java.lang.ref.WeakReference

/** Test support: drives the focused editor as an input method does. Debuggable builds only. */
class HybridEditorProbe : HybridEditorProbeSpec() {
  private var last = WeakReference<KitEditText>(null)

  override fun type(text: String): Boolean =
    connection()?.commitText(text, 1) ?: false

  override fun compose(text: String): Boolean =
    connection()?.setComposingText(text, 1) ?: false

  override fun commit(): Boolean =
    connection()?.finishComposingText() ?: false

  override fun pressReturn(hardware: Boolean): Boolean {
    if (!hardware) return connection()?.performEditorAction(EditorInfo.IME_ACTION_DONE) ?: false
    val editor = focused()?.takeUnless { it.isSecure } ?: return false
    val down = editor.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER))
    val up = editor.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER))
    return down && up
  }

  /** Android scales text through the system font scale, which a view cannot override. */
  override fun setTextSize(label: String, category: String): Boolean = false

  override fun readSemantics(label: String, activate: Boolean): FieldSemanticsReading? = null

  override fun readGlass(label: String): FieldGlassReading? = null

  // Android's ScrollView keeps the focused child visible when the window resizes for the keyboard.
  override fun showKeyboard(height: Double): Boolean = false

  override fun keyboardClearance(height: Double): Double = Double.NEGATIVE_INFINITY

  override fun read(): EditorReading {
    val editor = focused() ?: last.get()
      ?: return EditorReading(false, "", 0.0, false, "", 0.0, 0.0, 0.0, false, false, false)
    val density = editor.resources.displayMetrics.density
    val size = (editor.textSize / density).toDouble()
    val node = AccessibilityNodeInfoCompat.wrap(editor.createAccessibilityNodeInfo())
    return EditorReading(
      found = true,
      text = if (editor.isSecure) "" else editor.text.toString(),
      caret = if (editor.isSecure) 0.0 else editor.selectionStart.coerceAtLeast(0).toDouble(),
      composing = !editor.isSecure && editor.composing(),
      hint = listOfNotNull(node.error, node.hintText).joinToString(" "),
      fontSize = size,
      placeholderFontSize = size,
      height = (editor.height / density).toDouble(),
      searchReturnKey = editor.imeOptions and EditorInfo.IME_MASK_ACTION == EditorInfo.IME_ACTION_SEARCH,
      oneTimeCodeAutofill = editor.autofillHints?.contains("smsOTPCode") == true,
      numberPad = editor.inputType and InputType.TYPE_MASK_CLASS == InputType.TYPE_CLASS_NUMBER,
    )
  }

  private val KitEditText.isSecure: Boolean
    get() = transformationMethod is PasswordTransformationMethod

  private fun connection(): InputConnection? =
    focused()?.takeUnless { it.isSecure }?.onCreateInputConnection(EditorInfo())

  private fun focused(): KitEditText? {
    val editor = runCatching { AndroidHost.activity.currentFocus }.getOrNull() as? KitEditText ?: return null
    val debuggable = (editor.context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    if (!debuggable || !editor.hasFocus()) return null
    last = WeakReference(editor)
    return editor
  }

  companion object : HybridEditorProbeSpec.Companion {
    override fun constructor() = HybridEditorProbe()
  }
}
