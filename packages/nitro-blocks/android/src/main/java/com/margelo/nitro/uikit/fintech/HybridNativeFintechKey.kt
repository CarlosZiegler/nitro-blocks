package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import android.widget.TextView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class FintechKeyView(context: Context) : TextView(context) {
  var repeatEnabled = false
  var reducedMotion = false
    set(value) { field = value; if (value) refreshPress() }
  var pressScale = 0.97f
  var pressIn = 80L
  var release = 150L
  var fire: ((Boolean, Boolean) -> Unit)? = null
  private val keyBackground = fintechShape(radius = context.fintechDp(16).toFloat())
  var fill = Color.TRANSPARENT
    set(value) { field = value; refreshPress() }
  private var touchClick = false
  private var didRepeat = false
  private var tracking = false
  private val repeatKey = object : Runnable {
    override fun run() {
      if (!tracking || !isEnabled || !isAttachedToWindow) return
      didRepeat = true
      fire?.invoke(true, true)
      if (tracking && isEnabled) postDelayed(this, 85L)
    }
  }

  init {
    gravity = Gravity.CENTER
    textSize = 23f
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    background = keyBackground
    isFocusable = true
    isClickable = true
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.className = "android.widget.Button"
  }

  override fun setEnabled(enabled: Boolean) {
    super.setEnabled(enabled)
    if (!enabled) cancelTracking()
  }

  private fun refreshPress() {
    val alpha = if (isPressed) (Color.alpha(fill) * 0.65f).toInt() else Color.alpha(fill)
    keyBackground.setColor((fill and 0xffffff) or (alpha shl 24))
    val target = if (isPressed && !reducedMotion) pressScale else 1f
    animate().cancel()
    if (reducedMotion) { scaleX = 1f; scaleY = 1f }
    else animate().scaleX(target).scaleY(target).setInterpolator(DecelerateInterpolator())
      .setDuration(if (isPressed) pressIn else release).start()
  }

  override fun setPressed(pressed: Boolean) {
    super.setPressed(pressed)
    refreshPress()
  }

  override fun performClick(): Boolean {
    if (!isEnabled) return false
    super.performClick()
    fire?.invoke(false, touchClick)
    return true
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        tracking = true
        didRepeat = false
        isPressed = true
        if (repeatEnabled) postDelayed(repeatKey, 380L)
      }
      MotionEvent.ACTION_MOVE -> if (event.x !in 0f..width.toFloat() || event.y !in 0f..height.toFloat()) cancelTracking()
      MotionEvent.ACTION_UP -> {
        val shouldClick = tracking && !didRepeat && event.x in 0f..width.toFloat() && event.y in 0f..height.toFloat()
        cancelTracking()
        if (shouldClick) {
          touchClick = true
          try { performClick() } finally { touchClick = false }
        }
      }
      MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> cancelTracking()
    }
    return true
  }

  private fun cancelTracking() {
    tracking = false
    removeCallbacks(repeatKey)
    isPressed = false
  }

  override fun onDetachedFromWindow() {
    cancelTracking()
    animate().cancel()
    scaleX = 1f
    scaleY = 1f
    super.onDetachedFromWindow()
  }
}

class HybridNativeFintechKey private constructor(
  private val key: FintechKeyView,
  override val nativeState: ViewState,
) : HybridNativeFintechKeySpec(), NativeView, ViewOperations by nativeState {
  override var label = ""
    set(value) { field = value; key.contentDescription = value }
  override var glyph = ""
    set(value) { field = value; key.text = value }
  override var disabled = false
    set(value) { field = value; key.isEnabled = !value }
  override var repeats = false
    set(value) { field = value; key.repeatEnabled = value }
  override var reducedMotion = false
    set(value) { field = value; key.reducedMotion = value }
  override var foreground = 255.0
    set(value) { field = value; key.setTextColor(selectionColor(value)) }
  override var background = 0.0
    set(value) { field = value; key.fill = selectionColor(value) }
  override var pressedScale = 0.97
    set(value) { field = value; key.pressScale = value.toFloat() }
  override var pressIn = 0.08
    set(value) { field = value; key.pressIn = (value * 1000).toLong() }
  override var release = 0.15
    set(value) { field = value; key.release = (value * 1000).toLong() }
  override var onKey: Callback<(Boolean, Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    key.fire = { repeat, touch -> runCatching { onKey?.callSync(repeat, touch) } }
  }

  companion object : HybridNativeFintechKeySpec.Companion {
    override fun constructor(): HybridNativeFintechKey {
      val key = FintechKeyView(selectionContext())
      selectionTapTarget(key)
      return HybridNativeFintechKey(key, ViewState(key, selectionMeasure(key)))
    }
  }
}
