package com.margelo.nitro.uikit

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.EditorInfo
import android.widget.LinearLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.AndroidHost

class EditorTestActivity : Activity()

class EditorTestRunner : Instrumentation() {
  override fun onCreate(arguments: Bundle?) { start() }

  override fun onStart() {
    val output = StringBuilder()
    var failed = false
    val activity = startActivitySync(Intent(targetContext, EditorTestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    checkNotNull(uiAutomation)
    fun checkCase(name: String, test: () -> Unit) {
      var error: Throwable? = null
      runOnMainSync { error = runCatching(test).exceptionOrNull() }
      if (error == null) output.appendLine("PASS $name")
      else { failed = true; output.appendLine("FAIL $name: $error") }
    }
    runOnMainSync { AndroidHost.context = activity }

    var editor: KitEditText? = null
    var announcements = 0
    var submitCount = 0
    var lastText = ""
    fun field(): HybridNativeTextEditor {
      val host = HybridNativeTextEditor.constructor()
      val input = host.nativeState.editor as KitEditText
      editor = input
      val parent = object : LinearLayout(activity) {
        override fun requestSendAccessibilityEvent(child: View, event: AccessibilityEvent): Boolean {
          if (child === input && event.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT) announcements++
          return super.requestSendAccessibilityEvent(child, event)
        }
      }
      parent.orientation = LinearLayout.VERTICAL
      parent.addView(input)
      activity.setContentView(parent)
      lastText = ""
      host.onEdit = Callback { value: String -> lastText = value }
      host.onSubmit = Callback { submitCount++ }
      check(host.focus())
      return host
    }
    checkCase("hardware Enter submits once and soft actions still submit") {
      field()
      val input = checkNotNull(editor)
      check(input.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER)))
      check(input.dispatchKeyEvent(KeyEvent(0, 0, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER, 1)))
      check(input.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER)))
      check(submitCount == 1) { "Expected one hardware submit, saw $submitCount" }
      check(input.onCreateInputConnection(EditorInfo())!!.performEditorAction(EditorInfo.IME_ACTION_DONE))
      check(submitCount == 2) { "Soft action did not submit" }
    }
    checkCase("error carries invalid state without a second announcement from the editor") {
      val host = field()
      val input = checkNotNull(editor)
      check(activity.getSystemService(android.view.accessibility.AccessibilityManager::class.java)!!.isEnabled)
      announcements = 0
      host.error = "Enter a valid address"
      host.error = "Enter a valid address"
      val node = input.createAccessibilityNodeInfo()
      check(node.error == "Enter a valid address" && node.isContentInvalid)
      check(announcements == 0) { "Editor sent $announcements announcement(s) in addition to the shared service" }
    }
    checkCase("rerender does not overwrite confirmed composition or move the caret") {
      val host = field()
      val input = checkNotNull(editor)
      val connection = input.onCreateInputConnection(EditorInfo())!!
      check(connection.commitText("a", 1))
      check(connection.setComposingText("か", 1))
      check(BaseInputConnection.getComposingSpanStart(input.text) >= 0)
      check(lastText == "a") { "Provisional text escaped: $lastText" }
      host.setValue("a")
      check(connection.finishComposingText())
      check(lastText == "aか" && input.text.toString() == "aか" && input.selectionStart == 2) {
        "Native text ${input.text}, callback $lastText, caret ${input.selectionStart}"
      }
    }
    checkCase("blur sends pending IME text before notifying loss of focus") {
      val host = field()
      val input = checkNotNull(editor)
      var valueOnBlur: String? = null
      host.onFocusChange = Callback { focused: Boolean -> if (!focused) valueOnBlur = lastText }
      check(input.onCreateInputConnection(EditorInfo())!!.setComposingText("かな", 1))
      host.blur()
      check(valueOnBlur == "かな") { "Callback held $valueOnBlur at blur" }
      check(BaseInputConnection.getComposingSpanStart(input.text) < 0)
    }
    checkCase("an owner can load over-limit text and shorten it in the editor") {
      val host = field()
      val input = checkNotNull(editor)
      host.maxLength = 5.0
      host.setValue("1234567")
      check(input.text.toString() == "1234567") { "Owner value was truncated to ${input.text}" }
      input.setSelection(7)
      val connection = input.onCreateInputConnection(EditorInfo())!!
      connection.commitText("8", 1)
      check(input.text.toString() == "1234567")
      connection.deleteSurroundingText(1, 0)
      check(input.text.toString() == "123456" && lastText == "123456")
    }
    checkCase("measuring a padded editor does not request layout") {
      var calls = 0
      val input = object : android.widget.EditText(activity) {
        override fun requestLayout() { calls++; super.requestLayout() }
      }
      input.setPadding(9, 8, 7, 6)
      calls = 0
      editorMeasure(input, 48f).measure(100f, 1, Float.NaN, 0)
      check(calls == 0) { "Measurement caused $calls layout requests" }
    }
    checkCase("growing text areas invalidate their size while composition is still provisional") {
      val host = HybridNativeTextAreaEditor.constructor()
      val input = host.nativeState.editor as KitEditText
      activity.setContentView(input)
      host.minRows = 2.0
      host.maxRows = 5.0
      check(host.focus())
      val before = host.nativeState.layoutNode.invalidations
      val connection = input.onCreateInputConnection(EditorInfo())!!
      check(connection.setComposingText("か\nな\nは", 1))
      check(BaseInputConnection.getComposingSpanStart(input.text) >= 0)
      check(host.nativeState.layoutNode.invalidations > before) { "Size stayed unchanged while composing" }
    }
    finish(if (failed) Activity.RESULT_CANCELED else Activity.RESULT_OK, Bundle().apply { putString("stream", output.toString()) })
  }
}
