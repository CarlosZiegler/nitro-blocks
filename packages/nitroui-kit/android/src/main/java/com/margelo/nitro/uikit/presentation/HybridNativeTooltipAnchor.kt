package com.margelo.nitro.uikit

import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewTreeObserver
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs

/**
 * Watches the touches, hover and focus of the control it wraps without taking them. A long press
 * intercepts the rest of the gesture, which sends the control a cancel instead of a click.
 */
private class TooltipAnchorGroup(context: Context) : NitroViewGroup(context) {
  var longPressEnabled = true
  var hoverEnabled = true
  var focusEnabled = true
  var longPressMillis = 500L
  var onLongPress: (() -> Unit)? = null
  var onLongPressEnd: (() -> Unit)? = null
  var onHoverChange: ((Boolean) -> Unit)? = null
  var onFocusChange: ((Boolean) -> Unit)? = null
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private var revealed = false
  private var hovering = false
  private var focused = false
  private val reveal = Runnable {
    revealed = true
    parent?.requestDisallowInterceptTouchEvent(true)
    onLongPress?.invoke()
  }
  private val focusListener = ViewTreeObserver.OnGlobalFocusChangeListener { _, next ->
    val inside = focusEnabled && !isInTouchMode && next != null && isAncestorOf(next)
    if (inside != focused) {
      focused = inside
      onFocusChange?.invoke(inside)
    }
  }

  private fun isAncestorOf(view: View): Boolean {
    var current: View? = view
    while (current != null) {
      if (current === this) return true
      current = current.parent as? View
    }
    return false
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnGlobalFocusChangeListener(focusListener)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnGlobalFocusChangeListener(focusListener)
    removeCallbacks(reveal)
    super.onDetachedFromWindow()
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        revealed = false
        downX = event.x
        downY = event.y
        if (longPressEnabled) postDelayed(reveal, longPressMillis)
      }
      MotionEvent.ACTION_MOVE -> {
        if (!revealed && (abs(event.x - downX) > slop || abs(event.y - downY) > slop)) removeCallbacks(reveal)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        removeCallbacks(reveal)
        if (revealed) {
          revealed = false
          onLongPressEnd?.invoke()
          // Take the release so the control receives a cancel, not a click.
          return true
        }
      }
    }
    return revealed
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      if (revealed) {
        revealed = false
        onLongPressEnd?.invoke()
      }
      return true
    }
    return revealed || super.onTouchEvent(event)
  }

  override fun dispatchHoverEvent(event: MotionEvent): Boolean {
    if (hoverEnabled) {
      val inside = when (event.actionMasked) {
        MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE -> true
        else -> false
      }
      if (inside != hovering) {
        hovering = inside
        onHoverChange?.invoke(inside)
      }
    }
    return super.dispatchHoverEvent(event)
  }
}

class HybridNativeTooltipAnchor private constructor(
  private val group: TooltipAnchorGroup,
  override val nativeState: ViewState,
) : HybridNativeTooltipAnchorSpec(), NativeView, ViewOperations by nativeState {
  override var longPress = true
    set(value) { field = value; group.longPressEnabled = value }
  override var longPressDuration = 0.5
    set(value) { field = value; group.longPressMillis = (value * 1000).toLong() }
  override var hover = true
    set(value) { field = value; group.hoverEnabled = value }
  override var focus = true
    set(value) { field = value; group.focusEnabled = value }
  override var onLongPress: Callback<() -> Unit>? = null
  override var onLongPressEnd: Callback<() -> Unit>? = null
  override var onHoverChange: Callback<(inside: Boolean) -> Unit>? = null
  override var onFocusChange: Callback<(focused: Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    group.onLongPress = { runCatching { onLongPress?.callSync() } }
    group.onLongPressEnd = { runCatching { onLongPressEnd?.callSync() } }
    group.onHoverChange = { inside -> runCatching { onHoverChange?.callSync(inside) } }
    group.onFocusChange = { focused -> runCatching { onFocusChange?.callSync(focused) } }
  }

  companion object : HybridNativeTooltipAnchorSpec.Companion {
    override fun constructor(): HybridNativeTooltipAnchor {
      val group = TooltipAnchorGroup(AndroidHost.context)
      return HybridNativeTooltipAnchor(group, ViewState(group))
    }
  }
}
